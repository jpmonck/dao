#!/usr/bin/env node
/**
 * Reading audio pre-generation.
 *
 *   npx tsx scripts/generate-reading-audio.ts [--band N] [--item rd-b3-01]
 *       [--limit N] [--dry-run] [--concurrency 4] [--force]
 *
 * Reads the graded reading library (`content/reading/library.json`) and
 * synthesises every sentence with the voice assigned to its item. One file per
 * unique (text, voice) pair goes to `public/audio/reading/<sha1>.mp3`; the
 * mapping from `itemId#sentenceIndex` to file is recorded in
 * `content/generated/reading-audio.json`.
 *
 * Per-sentence is the unit because a learner reading Band 3 prose wants to
 * replay one sentence. The library is 50 items / 258 sentences / ~3,600
 * characters, so per-sentence costs the same few cents as per-item while being
 * far more useful. The plan prints both totals before anything is spent.
 *
 * Voice assignment is a seeded hash of `itemId` via
 * `lib/audio/reading-audio.ts`: the same item always sounds the same, and the
 * roster is the existing twelve-talker dialogue roster. Generation is
 * content-addressed and idempotent: re-running skips files that already exist
 * and only fills gaps (or everything with `--force`).
 */

import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

import {
  COST_PER_MILLION_CHARS,
  estimateCostUsd,
  pickProvider,
  type TtsProvider,
} from "@/lib/audio/tts";
import {
  DIALOGUE_TALKERS,
  type DialogueTalker,
} from "@/lib/audio/dialogue-audio";
import {
  castReadingTalker,
  parseReadingSentenceKey,
  readingSentenceKey,
  readingSentences,
  type ReadingAudioEntry,
  type ReadingAudioManifest,
} from "@/lib/audio/reading-audio";
import { libraryItems, type LibraryItem } from "@/lib/reading/library";

const ROOT = process.cwd();
const AUDIO_DIR = path.join(ROOT, "public", "audio", "reading");
const MANIFEST_PATH = path.join(ROOT, "content", "generated", "reading-audio.json");

const BANDS = [1, 2, 3, 4, 5, 6, 7] as const;
const MAX_ATTEMPTS = 3;
const PROGRESS_EVERY = 25;
const DEFAULT_CONCURRENCY = 4;

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

interface Options {
  band?: number;
  item?: string;
  limit?: number;
  dryRun: boolean;
  concurrency: number;
  force: boolean;
  help: boolean;
}

const HELP = `Reading audio pre-generation

Usage:
  npx tsx scripts/generate-reading-audio.ts [options]

Options:
  --band N            Only items in one HSK band (1-7)
  --item ID           Only one item, e.g. rd-b3-01
  --limit N           Cap the number of items to process
  --dry-run           Report sentences/files/characters/cost; no network, no writes
  --concurrency N     Parallel synthesis jobs (default ${DEFAULT_CONCURRENCY})
  --force             Re-synthesise files that already exist
  -h, --help          Show this help

Environment:
  AZURE_SPEECH_KEY + AZURE_SPEECH_REGION  (preferred)
  ELEVENLABS_API_KEY                      (fallback; Azure voice names are
                                           mapped by lib/audio/tts.ts)

The key is per sentence: <itemId>#<sentenceIndex>, e.g. rd-b3-01#2.
`;

function parseInteger(flag: string, raw: string): number {
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${flag} must be a positive integer, got "${raw}".`);
  }
  return value;
}

function parseArgs(argv: string[]): Options {
  const options: Options = {
    dryRun: false,
    concurrency: DEFAULT_CONCURRENCY,
    force: false,
    help: false,
  };

  const args = [...argv];
  while (args.length > 0) {
    const token = args.shift()!;
    const eq = token.indexOf("=");
    const flag = eq === -1 ? token : token.slice(0, eq);
    const inline = eq === -1 ? undefined : token.slice(eq + 1);

    const takeValue = (): string => {
      if (inline !== undefined) return inline;
      const next = args.shift();
      if (next === undefined) throw new Error(`${flag} requires a value.`);
      return next;
    };

    switch (flag) {
      case "--band": {
        const raw = takeValue();
        const band = Number(raw);
        if (!(BANDS as readonly number[]).includes(band)) {
          throw new Error(`--band must be one of ${BANDS.join(", ")}, got "${raw}".`);
        }
        options.band = band;
        break;
      }
      case "--item":
        options.item = takeValue();
        break;
      case "--limit":
        options.limit = parseInteger("--limit", takeValue());
        break;
      case "--concurrency":
        options.concurrency = parseInteger("--concurrency", takeValue());
        break;
      case "--dry-run":
        options.dryRun = true;
        break;
      case "--force":
        options.force = true;
        break;
      case "-h":
      case "--help":
        options.help = true;
        break;
      default:
        throw new Error(`Unknown option "${token}". Use --help for usage.`);
    }
  }

  return options;
}

/** Best-effort: scripts do not get Next's automatic .env loading. */
function loadDotEnv(): void {
  for (const name of [".env.local", ".env"]) {
    const file = path.join(ROOT, name);
    if (!fs.existsSync(file)) continue;
    try {
      process.loadEnvFile(file);
      return;
    } catch {
      // Older Node or a malformed file: fall back to the ambient environment.
    }
  }
}

// ---------------------------------------------------------------------------
// Plan
// ---------------------------------------------------------------------------

interface FilePlan {
  /** `reading/<sha1>.mp3`, also the path under `public/audio`. */
  slug: string;
  absolute: string;
  url: string;
  text: string;
  voice: string;
  talker: string;
}

interface SentencePlan extends FilePlan {
  key: string;
  itemId: string;
  sentenceIndex: number;
}

interface Plan {
  items: LibraryItem[];
  sentences: SentencePlan[];
  files: Map<string, FilePlan>;
  talkers: Set<string>;
  /** Whole-item alternative, for the cost comparison in the report. */
  itemCharacters: number;
}

function sha1(value: string): string {
  return createHash("sha1").update(value, "utf8").digest("hex");
}

/** `reading/<sha1>.mp3`, keyed by voice *and* text. */
function slugFor(text: string, voice: string): string {
  return `reading/${sha1(`reading-audio|zh|${voice}|${text}`)}.mp3`;
}

function sentenceTexts(item: LibraryItem): string[] {
  return readingSentences(item.paragraphs.join("\n"));
}

function buildPlan(items: LibraryItem[]): Plan {
  const sentences: SentencePlan[] = [];
  const files = new Map<string, FilePlan>();
  const talkers = new Set<string>();
  let itemCharacters = 0;

  for (const item of items) {
    itemCharacters += item.paragraphs.join("").length;
    const talker: DialogueTalker = castReadingTalker(item.id);
    talkers.add(talker.voice);

    sentenceTexts(item).forEach((text, sentenceIndex) => {
      const slug = slugFor(text, talker.voice);
      const absolute = path.join(ROOT, "public", "audio", slug);
      const url = `/audio/${slug}`;

      if (!files.has(slug)) {
        files.set(slug, {
          slug,
          absolute,
          url,
          text,
          voice: talker.voice,
          talker: talker.id,
        });
      }

      sentences.push({
        key: readingSentenceKey(item.id, sentenceIndex),
        itemId: item.id,
        sentenceIndex,
        slug,
        absolute,
        url,
        text,
        voice: talker.voice,
        talker: talker.id,
      });
    });
  }

  return { items, sentences, files, talkers, itemCharacters };
}

// ---------------------------------------------------------------------------
// Manifest
// ---------------------------------------------------------------------------

const EMPTY_MANIFEST: ReadingAudioManifest = {
  generatedAt: "",
  provider: "unknown",
  talkers: {},
  entries: {},
};

function readManifest(): ReadingAudioManifest {
  try {
    const raw = JSON.parse(
      fs.readFileSync(MANIFEST_PATH, "utf8"),
    ) as Partial<ReadingAudioManifest>;
    if (raw && typeof raw === "object" && raw.entries && typeof raw.entries === "object") {
      return {
        generatedAt: typeof raw.generatedAt === "string" ? raw.generatedAt : "",
        provider: typeof raw.provider === "string" ? raw.provider : "unknown",
        talkers:
          raw.talkers && typeof raw.talkers === "object" ? raw.talkers : {},
        entries: raw.entries,
      };
    }
  } catch {
    // Missing or corrupt: start empty. The full library rebuilds every entry.
  }
  return { ...EMPTY_MANIFEST, entries: {}, talkers: {} };
}

function writeManifest(manifest: ReadingAudioManifest): void {
  fs.mkdirSync(path.dirname(MANIFEST_PATH), { recursive: true });
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
}

function fileOnDisk(url: string): boolean {
  if (!url.startsWith("/audio/")) return false;
  try {
    return fs.statSync(path.join(ROOT, "public", url.slice(1))).isFile();
  } catch {
    return false;
  }
}

function talkerMetadata(
  voice: string,
  fallback: ReadingAudioManifest["talkers"],
): { gender: string; label: string } {
  const known = DIALOGUE_TALKERS.find((talker) => talker.voice === voice);
  if (known) return { gender: known.gender, label: known.label };
  return fallback[voice] ?? { gender: "unknown", label: voice };
}

// ---------------------------------------------------------------------------
// Generation
// ---------------------------------------------------------------------------

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function synthesizeWithRetry(
  provider: TtsProvider,
  file: FilePlan,
): Promise<Uint8Array> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      const result = await provider.synthesize({
        text: file.text,
        lang: "zh",
        voice: file.voice,
        format: "mp3",
      });
      return result.audio;
    } catch (error) {
      lastError = error;
      if (attempt < MAX_ATTEMPTS) await sleep(500 * 2 ** (attempt - 1));
    }
  }

  throw lastError;
}

async function runPool<T>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  if (items.length === 0) return;
  let cursor = 0;
  const width = Math.max(1, Math.min(concurrency, items.length));

  const runners = Array.from({ length: width }, async () => {
    while (true) {
      const index = cursor;
      cursor += 1;
      if (index >= items.length) return;
      await worker(items[index]!);
    }
  });

  await Promise.all(runners);
}

function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

function formatMoney(value: number): string {
  return `$${value.toFixed(4)}`;
}

function formatNumber(value: number): string {
  return value.toLocaleString("en-US");
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function characterCount(files: ReadonlyMap<string, FilePlan>): number {
  let total = 0;
  for (const file of files.values()) total += Array.from(file.text).length;
  return total;
}

function existingBytes(files: ReadonlyMap<string, FilePlan>): number {
  let total = 0;
  for (const file of files.values()) {
    try {
      total += fs.statSync(file.absolute).size;
    } catch {
      // Counted as missing elsewhere.
    }
  }
  return total;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  loadDotEnv();

  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(HELP);
    return;
  }

  let items = libraryItems();
  if (options.band !== undefined) items = items.filter((item) => item.band === options.band);
  if (options.item) items = items.filter((item) => item.id === options.item);

  if (items.length === 0) {
    const scope = options.item
      ? `reading item "${options.item}"${options.band ? ` in band ${options.band}` : ""}`
      : options.band
        ? `band ${options.band}`
        : "the graded reading library";
    console.error(`No reading items found for ${scope}.`);
    process.exitCode = 1;
    return;
  }

  if (options.limit !== undefined) items = items.slice(0, options.limit);

  const plan = buildPlan(items);
  const totalFiles = plan.files.size;

  console.log("Reading audio pre-generation");
  console.log(`  items:           ${formatNumber(plan.items.length)}`);
  console.log(`  sentences:       ${formatNumber(plan.sentences.length)} (one key per sentence)`);
  console.log(`  unique files:    ${formatNumber(totalFiles)} (by text + voice)`);
  console.log(`  talkers:         ${formatNumber(plan.talkers.size)} of ${DIALOGUE_TALKERS.length}`);

  if (plan.sentences.length === 0) {
    console.log("  nothing to do: no item carries a sentence.");
    return;
  }

  const characters = characterCount(plan.files);
  const estimatedCost = estimateCostUsd(characters);
  const itemCost = estimateCostUsd(plan.itemCharacters);
  const missing = [...plan.files.values()].filter((file) => {
    if (options.force) return true;
    try {
      return fs.statSync(file.absolute).size <= 0;
    } catch {
      return true;
    }
  });
  const skippedExisting = plan.files.size - missing.length;

  console.log(`  missing files:   ${formatNumber(missing.length)}`);
  console.log(`  characters:      ${formatNumber(characters)} (unique, per sentence)`);
  console.log(
    `  estimated cost:  ${formatMoney(estimatedCost)} at $${COST_PER_MILLION_CHARS}/1M characters`,
  );
  console.log(
    `  per-item compare: ${formatNumber(plan.items.length)} files, ` +
      `${formatNumber(plan.itemCharacters)} characters, ${formatMoney(itemCost)} ` +
      `(per-sentence is +${formatNumber(plan.sentences.length - plan.items.length)} clips for ` +
      `${formatMoney(Math.abs(estimatedCost - itemCost))})`,
  );
  console.log(`  bytes on disk:   ${formatBytes(existingBytes(plan.files))}`);

  const provider = pickProvider();
  const configured = provider.name !== "none";
  console.log(`  provider:        ${configured ? provider.name : "none (not configured)"}`);

  if (options.dryRun) {
    console.log("");
    console.log("Dry run: nothing was written and no API calls were made.");
    if (!configured) {
      console.log(
        "No TTS provider configured. Set AZURE_SPEECH_KEY + AZURE_SPEECH_REGION " +
          "(preferred) or ELEVENLABS_API_KEY, then run without --dry-run.",
      );
    }
    return;
  }

  if (!configured && missing.length > 0) {
    console.error("");
    console.error(
      `No TTS provider configured but ${formatNumber(missing.length)} file(s) need synthesis.`,
    );
    console.error(
      "Set AZURE_SPEECH_KEY + AZURE_SPEECH_REGION (preferred) or ELEVENLABS_API_KEY.",
    );
    console.error(
      "To inspect the job without keys: npx tsx scripts/generate-reading-audio.ts --dry-run",
    );
    process.exitCode = 1;
    return;
  }

  const started = Date.now();
  let processed = 0;
  let generated = 0;
  let failed = 0;
  const skipped = skippedExisting;

  const recordProgress = (): void => {
    if (processed % PROGRESS_EVERY !== 0) return;
    console.log(
      `  [${processed}/${missing.length}] generated ${generated} · skipped ${skipped} · ` +
        `failed ${failed} · ${formatSeconds(Date.now() - started)}`,
    );
  };

  await runPool(missing, options.concurrency, async (file) => {
    try {
      const audio = await synthesizeWithRetry(provider, file);
      fs.mkdirSync(path.dirname(file.absolute), { recursive: true });
      fs.writeFileSync(file.absolute, audio);
      generated += 1;
    } catch (error) {
      failed += 1;
      console.error(`  FAILED ${file.slug} (${file.voice}): ${errorMessage(error)}`);
      console.error(`         text: ${JSON.stringify(file.text.slice(0, 80))}`);
    } finally {
      processed += 1;
      recordProgress();
    }
  });

  // Rebuild entries for every planned sentence that now has a file, preserving
  // entries from other runs only when their file still exists. A manifest that
  // points at a missing mp3 is worse than no entry at all.
  const previous = readManifest();
  const entries: Record<string, ReadingAudioEntry> = {};
  for (const [key, entry] of Object.entries(previous.entries)) {
    if (parseReadingSentenceKey(key) && fileOnDisk(entry.file)) entries[key] = entry;
  }

  let missingSentences = 0;
  const usedVoices = new Set<string>();

  for (const sentence of plan.sentences) {
    let bytes: number;
    try {
      bytes = fs.statSync(sentence.absolute).size;
    } catch {
      missingSentences += 1;
      continue;
    }
    if (bytes <= 0) {
      missingSentences += 1;
      continue;
    }
    usedVoices.add(sentence.voice);
    entries[sentence.key] = {
      lang: "zh",
      text: sentence.text,
      file: sentence.url,
      bytes,
      voice: sentence.voice,
      talker: sentence.talker,
    };
  }

  // Talkers: roster order first, then any voice a previous run left behind.
  // A filtered `--item`/`--band` run must not shrink the roster the rest of the
  // library still needs.
  const manifestVoices = new Set<string>(usedVoices);
  for (const entry of Object.values(entries)) manifestVoices.add(entry.voice);

  const talkers: ReadingAudioManifest["talkers"] = {};
  for (const item of DIALOGUE_TALKERS) {
    if (manifestVoices.has(item.voice)) {
      talkers[item.voice] = { gender: item.gender, label: item.label };
    }
  }
  for (const voice of manifestVoices) {
    if (!talkers[voice]) talkers[voice] = talkerMetadata(voice, previous.talkers);
  }

  const manifest: ReadingAudioManifest = {
    generatedAt: new Date().toISOString(),
    provider: configured ? provider.name : previous.provider || "unknown",
    talkers,
    entries,
  };
  writeManifest(manifest);

  const manifestFiles = new Set(Object.values(entries).map((entry) => entry.file));
  let manifestBytes = 0;
  for (const file of manifestFiles) {
    try {
      manifestBytes += fs.statSync(path.join(ROOT, "public", file.slice(1))).size;
    } catch {
      // Ignore: the entry was checked above.
    }
  }

  console.log("");
  console.log(
    `Done in ${formatSeconds(Date.now() - started)}: ` +
      `generated ${generated}, skipped ${skipped}, failed ${failed}` +
      (missingSentences > 0 ? `, ${missingSentences} sentence(s) without a file` : "") +
      ".",
  );
  console.log(
    `Manifest: ${path.relative(ROOT, MANIFEST_PATH)} ` +
      `(${formatNumber(Object.keys(entries).length)} entries, ` +
      `${formatNumber(manifestFiles.size)} files, ` +
      `${formatBytes(manifestBytes)}, ${formatNumber(Object.keys(talkers).length)} talkers)`,
  );

  if (failed > 0 || missingSentences > 0) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(`generate:reading-audio failed: ${errorMessage(error)}`);
  process.exitCode = 1;
});
