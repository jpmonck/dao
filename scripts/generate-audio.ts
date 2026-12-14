#!/usr/bin/env node
/**
 * Static audio pre-generation.
 *
 *   pnpm audio:generate [--band N] [--unit hsk1-u001] [--limit N]
 *                       [--dry-run] [--concurrency 4] [--force]
 *
 * The lesson builder is the source of truth: this script only reads
 * `getLessonScript(unitId)`, collects segments that carry both `speak.text`
 * and an `audioKey`, and writes one file per unique (lang, text) pair to
 * `public/audio/<lang>/<sha1>.mp3`.
 *
 * Generation is one-time and content-addressed, so re-running is cheap and
 * idempotent. The manifest at `content/generated/audio-manifest.json` maps
 * every lesson `audioKey` back to its file so the runtime never has to guess.
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

import type { HskBand } from "@/content/schema";
import { HSK_BANDS } from "@/content/schema";
import {
  getCharacters,
  getLessonScript,
  getUnits,
  getWordsForUnit,
} from "@/lib/content/load";
import {
  COST_PER_MILLION_CHARS,
  estimateCostUsd,
  pickProvider,
  slugFor,
  voiceFor,
  type TtsProvider,
  type VoiceRole,
} from "@/lib/audio/tts";
import type { LessonScript } from "@/lib/audio/types";

const ROOT = process.cwd();
const AUDIO_DIR = path.join(ROOT, "public", "audio");
const MANIFEST_PATH = path.join(ROOT, "content", "generated", "audio-manifest.json");
const MAX_ATTEMPTS = 3;
const PROGRESS_EVERY = 25;

type Lang = "zh" | "en";

interface Options {
  band?: HskBand;
  unit?: string;
  limit?: number;
  dryRun: boolean;
  concurrency: number;
  force: boolean;
  wordsOnly: boolean;
  help: boolean;
}

interface PlanItem {
  /** `zh/<sha1>.mp3` — also the object-storage key. */
  slug: string;
  lang: Lang;
  text: string;
  voice: string;
  rate?: number;
  /** Every lesson key that resolves to this file. */
  audioKeys: Set<string>;
}

interface ManifestEntry {
  lang: Lang;
  text: string;
  file: string;
  bytes: number;
  /** Written when ffprobe could read it; absent when it could not. */
  durationMs?: number;
  voice: string;
}

interface AudioManifest {
  generatedAt: string;
  provider: string;
  entries: Record<string, ManifestEntry>;
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

const HELP = `Static audio pre-generation

Usage:
  pnpm audio:generate [options]

Options:
  --band N            Only units in one HSK band (1-7)
  --unit ID           Only one unit, e.g. hsk1-u001
  --limit N           Cap the number of unique audio files to process
  --dry-run           Report files/characters/cost; no network, no writes
  --concurrency N     Parallel synthesis jobs (default 4)
  --force             Re-synthesise files that already exist
  --words-only        Only word clips (skip lesson sentences)
  -h, --help          Show this help

Environment:
  AZURE_SPEECH_KEY + AZURE_SPEECH_REGION  (preferred)
  ELEVENLABS_API_KEY                      (fallback; optional ELEVENLABS_VOICE_ID)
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
    concurrency: 4,
    force: false,
    wordsOnly: false,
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
        if (!(HSK_BANDS as readonly number[]).includes(band)) {
          throw new Error(`--band must be one of ${HSK_BANDS.join(", ")}, got "${raw}".`);
        }
        options.band = band as HskBand;
        break;
      }
      case "--unit":
        options.unit = takeValue();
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
      case "--words-only":
        options.wordsOnly = true;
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
// Planning
// ---------------------------------------------------------------------------

function collectItems(scripts: LessonScript[]): PlanItem[] {
  const bySlug = new Map<string, PlanItem>();

  for (const script of scripts) {
    for (const segment of script.segments) {
      const speak = segment.speak;
      if (!speak?.text || !segment.audioKey) continue;

      const lang: Lang = speak.lang ?? "zh";
      const slug = slugFor(speak.text, lang);
      const existing = bySlug.get(slug);

      if (existing) {
        existing.audioKeys.add(segment.audioKey);
        continue;
      }

      const role: VoiceRole = speak.role ?? segment.speaker;
      bySlug.set(slug, {
        slug,
        lang,
        text: speak.text,
        voice: voiceFor(role, lang),
        rate: speak.rate,
        audioKeys: new Set([segment.audioKey]),
      });
    }
  }

  return Array.from(bySlug.values());
}

/**
 * One clip per character, keyed `c<codepoint>`.
 *
 * The character page is where a learner meets a character on its own, before
 * any word contains it, and it had no recorded audio at all: 3,088 characters
 * played through browser speech, or said nothing when no Mandarin voice was
 * installed. A character's clip is usually the same sound as the one-syllable
 * word for it, so most of these files already exist and only the key is new.
 */
function collectCharacterItems(): PlanItem[] {
  const bySlug = new Map<string, PlanItem>();
  for (const character of getCharacters()) {
    if (!character.audioKey || !character.hanzi) continue;
    const slug = slugFor(character.hanzi, "zh");
    const existing = bySlug.get(slug);
    if (existing) {
      existing.audioKeys.add(character.audioKey);
      continue;
    }
    bySlug.set(slug, {
      slug,
      lang: "zh",
      text: character.hanzi,
      voice: voiceFor("tutor", "zh"),
      audioKeys: new Set([character.audioKey]),
    });
  }
  return Array.from(bySlug.values());
}

function absolutePathFor(slug: string): string {
  return path.join(AUDIO_DIR, slug);
}

/**
 * One clip per word, independent of whether a lesson happens to drill it.
 *
 * A lesson presents between ten and seventy of its unit's words, but the unit
 * page, the vocabulary pages and the review deck show every one of them. Those
 * surfaces could only fall back to the browser's speech synthesiser, which on a
 * machine without a Mandarin voice reads the hanzi with an English voice — or
 * refuses and says so. 3,024 of the syllabus's 10,940 words had no clip for
 * exactly this reason, so the flashcard for 爱护 could sound like nothing at
 * all while the lesson's own audio for it was already recorded.
 *
 * The word voice is the tutor, which is the voice a lesson uses to reveal a
 * word, so a card and its lesson agree.
 */
function collectWordItems(units: ReturnType<typeof getUnits>): PlanItem[] {
  const bySlug = new Map<string, PlanItem>();
  for (const unit of units) {
    for (const word of getWordsForUnit(unit.id)) {
      if (!word.audioKey || !word.hanzi) continue;
      const slug = slugFor(word.hanzi, "zh");
      const existing = bySlug.get(slug);
      if (existing) {
        existing.audioKeys.add(word.audioKey);
        continue;
      }
      bySlug.set(slug, {
        slug,
        lang: "zh",
        text: word.hanzi,
        voice: voiceFor("tutor", "zh"),
        audioKeys: new Set([word.audioKey]),
      });
    }
  }
  return Array.from(bySlug.values());
}

function urlPathFor(slug: string): string {
  return `/audio/${slug}`;
}

function characterCount(items: PlanItem[]): number {
  let total = 0;
  for (const item of items) total += Array.from(item.text).length;
  return total;
}

// ---------------------------------------------------------------------------
// Manifest
// ---------------------------------------------------------------------------

function readManifest(): AudioManifest {
  try {
    const raw = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8")) as Partial<AudioManifest>;
    if (raw && typeof raw === "object" && raw.entries && typeof raw.entries === "object") {
      return {
        generatedAt: typeof raw.generatedAt === "string" ? raw.generatedAt : "",
        provider: typeof raw.provider === "string" ? raw.provider : "unknown",
        entries: raw.entries,
      };
    }
  } catch {
    // Missing or corrupt manifest: start from an empty one, never clobber data
    // we cannot read (we simply cannot merge it).
  }
  return { generatedAt: "", provider: "unknown", entries: {} };
}

function writeManifest(manifest: AudioManifest): void {
  fs.mkdirSync(path.dirname(MANIFEST_PATH), { recursive: true });
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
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

/**
 * The clip's real length, recorded so the lesson timeline can be scheduled over
 * it instead of over an estimate of the text.
 *
 * Optional on purpose: a machine without ffprobe still generates audio, and the
 * manifest simply has no duration for those clips until `pnpm audio:durations`
 * fills them in. A missing duration is the old behaviour, not a failure.
 */
/**
 * Read a clip's duration, or give up.
 *
 * `execFileSync` blocks the whole process, so an ffprobe that hangs — on a
 * half-written file, or a filesystem that stops answering — never returns and
 * `runPool` never finishes. That is not hypothetical: forty-eight renders sat
 * at 0% CPU for eight hours this way, each one holding the manifest. A missing
 * duration is already handled (the entry keeps its bytes and drops the field),
 * so a timeout is strictly better than waiting forever.
 */
/**
 * Is this clip already described by the manifest, for every key it serves?
 *
 * A clip with no recorded duration is not "recorded" — the field is optional,
 * so a previous run that could not probe it left it out, and the next run
 * should try again rather than accepting a register with a gap in it.
 */
function isAlreadyRecorded(
  item: PlanItem,
  file: string,
  entries: Record<string, ManifestEntry>,
): boolean {
  let size: number;
  try {
    size = fs.statSync(file).size;
  } catch {
    return false;
  }
  if (size === 0) return false;
  const expectedFile = urlPathFor(item.slug);
  return [...item.audioKeys].every((audioKey) => {
    const entry = entries[audioKey];
    return (
      entry !== undefined &&
      entry.file === expectedFile &&
      entry.bytes === size &&
      typeof entry.durationMs === "number" &&
      entry.durationMs > 0 &&
      entry.text === item.text
    );
  });
}

function probeDurationMs(file: string): number | null {
  try {
    const out = execFileSync(
      "ffprobe",
      ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file],
      { encoding: "utf8", timeout: 10_000, killSignal: "SIGKILL" },
    );
    const seconds = Number(out.trim());
    if (!Number.isFinite(seconds) || seconds <= 0) return null;
    return Math.round(seconds * 1000);
  } catch {
    return null;
  }
}

async function synthesizeWithRetry(
  provider: TtsProvider,
  item: PlanItem,
): Promise<Uint8Array> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      const result = await provider.synthesize({
        text: item.text,
        lang: item.lang,
        voice: item.voice,
        rate: item.rate,
        format: "mp3",
      });
      return result.audio;
    } catch (error) {
      lastError = error;
      if (attempt < MAX_ATTEMPTS) {
        // 500ms, 1s — small enough for a rate-limit hiccup, short enough to
        // keep a 1,000-file job moving.
        await sleep(500 * 2 ** (attempt - 1));
      }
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
      await worker(items[index]);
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

  let units = getUnits(options.band);
  if (options.unit) units = units.filter((unit) => unit.id === options.unit);

  if (units.length === 0) {
    const scope = options.unit
      ? `unit "${options.unit}"${options.band ? ` in band ${options.band}` : ""}`
      : options.band
        ? `band ${options.band}`
        : "the spine";
    console.error(`No units found for ${scope}.`);
    process.exitCode = 1;
    return;
  }

  const scripts: LessonScript[] = [];
  for (const unit of units) {
    const built = getLessonScript(unit.id);
    if (built) scripts.push(built.script);
  }

  let items = options.wordsOnly ? [] : collectItems(scripts);
  // Word clips: the unit page, vocabulary pages and review deck show words the
  // lesson does not drill. Merge by slug so a word already recorded as part of
  // a lesson keeps that clip rather than a second copy.
  const wordItems = collectWordItems(units);
  const characterItems = collectCharacterItems();
  /**
   * Merge by file, never drop.
   *
   * Two keys can name the same sound: the word 一 and the character 一 are one
   * file, and so is a one-syllable word and its character. Dropping the second
   * key would leave the manifest without a mapping for the character page even
   * though the audio exists, which is exactly the bug this collection was
   * written to find.
   */
  const bySlug = new Map(items.map((item) => [item.slug, item]));
  const countNew = (incoming: PlanItem[]): number => {
    let added = 0;
    for (const item of incoming) {
      const existing = bySlug.get(item.slug);
      if (existing) {
        for (const key of item.audioKeys) existing.audioKeys.add(key);
        continue;
      }
      bySlug.set(item.slug, item);
      items.push(item);
      added += 1;
    }
    return added;
  };
  const wordsOnly = countNew(wordItems);
  const characterOnly = countNew(characterItems);
  const allCount = items.length;
  if (options.limit !== undefined) items = items.slice(0, options.limit);

  console.log("Audio pre-generation");
  console.log(`  units:           ${units.length}/${getUnits(options.band).length}`);
  if (options.unit) console.log(`  unit filter:     ${options.unit}`);
  console.log(
    `  unique files:    ${formatNumber(items.length)}` +
      (options.limit !== undefined ? ` (of ${formatNumber(allCount)}, --limit ${options.limit})` : ""),
  );
  console.log(`  word-only clips: ${formatNumber(wordsOnly)}`);
  console.log(`  char-only clips: ${formatNumber(characterOnly)}`);

  if (items.length === 0) {
    console.log("  nothing to do: no segments with both speak.text and audioKey.");
    return;
  }

  const totalChars = characterCount(items);
  const estimatedCost = estimateCostUsd(totalChars);
  const missing = items.filter((item) => options.force || !fs.existsSync(absolutePathFor(item.slug)));

  console.log(`  missing files:   ${formatNumber(missing.length)}`);
  console.log(`  characters:      ${formatNumber(totalChars)} (unique)`);
  console.log(
    `  estimated cost:  ${formatMoney(estimatedCost)} at $${COST_PER_MILLION_CHARS}/1M characters`,
  );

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
    console.error("To inspect the job without keys: pnpm audio:generate --dry-run");
    process.exitCode = 1;
    return;
  }

  const manifest = readManifest();
  const started = Date.now();
  let processed = 0;
  let generated = 0;
  let skipped = 0;
  let failed = 0;

  const recordProgress = (): void => {
    if (processed % PROGRESS_EVERY !== 0) return;
    console.log(
      `  [${processed}/${items.length}] generated ${generated} · skipped ${skipped} · ` +
        `failed ${failed} · ${formatSeconds(Date.now() - started)}`,
    );
  };

  await runPool(items, options.concurrency, async (item) => {
    const file = absolutePathFor(item.slug);
    const exists = fs.existsSync(file);

    try {
      if (exists && !options.force && isAlreadyRecorded(item, file, manifest.entries)) {
        // Nothing to do and nothing to learn: the clip is on disk and the
        // manifest already describes it. Probing anyway is what made a no-op
        // run take hours — one ffprobe subprocess per clip, ~1.6s each across
        // 14,000 clips, for information the manifest already had.
        skipped += 1;
        return;
      }

      if (exists && !options.force) {
        skipped += 1;
      } else {
        const audio = await synthesizeWithRetry(provider, item);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, audio);
        generated += 1;
      }

      const bytes = fs.statSync(file).size;
      const durationMs = probeDurationMs(file);
      for (const audioKey of item.audioKeys) {
        manifest.entries[audioKey] = {
          lang: item.lang,
          text: item.text,
          file: urlPathFor(item.slug),
          bytes,
          ...(durationMs ? { durationMs } : {}),
          voice: item.voice,
        };
      }
    } catch (error) {
      failed += 1;
      console.error(`  FAILED ${item.slug} (${item.lang}): ${errorMessage(error)}`);
      console.error(`         text: ${JSON.stringify(item.text.slice(0, 80))}`);
    } finally {
      processed += 1;
      recordProgress();
    }
  });

  manifest.generatedAt = new Date().toISOString();
  manifest.provider = configured ? provider.name : manifest.provider;
  writeManifest(manifest);

  const manifestEntries = Object.keys(manifest.entries).length;
  console.log("");
  console.log(
    `Done in ${formatSeconds(Date.now() - started)}: ` +
      `generated ${generated}, skipped ${skipped}, failed ${failed}.`,
  );
  console.log(
    `Manifest: ${path.relative(ROOT, MANIFEST_PATH)} ` +
      `(${formatNumber(manifestEntries)} entries, provider ${manifest.provider})`,
  );

  if (failed > 0) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(`audio:generate failed: ${errorMessage(error)}`);
  process.exitCode = 1;
});
