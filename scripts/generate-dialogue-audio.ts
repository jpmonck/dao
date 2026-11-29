#!/usr/bin/env node
/**
 * Dialogue audio pre-generation.
 *
 *   npx tsx scripts/generate-dialogue-audio.ts [--band N] [--unit hsk1-u001]
 *       [--limit N] [--dry-run] [--concurrency 4] [--force]
 *
 * Reads `content/dialogues/hsk1.json` … `hsk7.json`, synthesises every turn's
 * hanzi in the voice of that turn's speaker, and writes one file per unique
 * (text, voice) pair to `public/audio/dialogue/<sha1>.mp3`. The mapping from
 * `unitId#turnIndex` to file is recorded in
 * `content/generated/dialogue-audio.json`.
 *
 * Voice assignment is a seeded hash of `unitId`, never `Math.random`: the same
 * dialogue always casts the same two talkers, and the pairs vary across the
 * corpus so a learner hears many people rather than one narrator. The talker
 * roster itself lives in `lib/audio/dialogue-audio.ts` so the reader and the
 * generator cannot drift.
 *
 * Generation is content-addressed and idempotent: re-running skips files that
 * already exist and only fills gaps (or everything with `--force`).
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
  dialogueTurnKey,
  parseDialogueTurnKey,
  type DialogueAudioEntry,
  type DialogueAudioManifest,
  type DialogueSpeaker,
  type DialogueTalker,
} from "@/lib/audio/dialogue-audio";

const ROOT = process.cwd();
const DIALOGUE_DIR = path.join(ROOT, "content", "dialogues");
const AUDIO_DIR = path.join(ROOT, "public", "audio", "dialogue");
const MANIFEST_PATH = path.join(
  ROOT,
  "content",
  "generated",
  "dialogue-audio.json",
);

const BANDS = [1, 2, 3, 4, 5, 6, 7] as const;
const MAX_ATTEMPTS = 3;
const PROGRESS_EVERY = 25;
const DEFAULT_CONCURRENCY = 4;

// ---------------------------------------------------------------------------
// Corpus
// ---------------------------------------------------------------------------

interface CorpusTurn {
  speaker?: DialogueSpeaker;
  hanzi?: string;
  pinyin?: string;
  en?: string;
}

interface CorpusDialogue {
  unitId?: string;
  title?: string;
  setting?: string;
  turns?: CorpusTurn[];
}

interface CorpusFile {
  band?: number;
  dialogues?: CorpusDialogue[];
}

interface DialogueWithBand {
  band: number;
  unitId: string;
  turns: CorpusTurn[];
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

interface Options {
  band?: number;
  unit?: string;
  limit?: number;
  dryRun: boolean;
  concurrency: number;
  force: boolean;
  help: boolean;
}

const HELP = `Dialogue audio pre-generation

Usage:
  npx tsx scripts/generate-dialogue-audio.ts [options]

Options:
  --band N            Only dialogues in one HSK band (1-7)
  --unit ID           Only one dialogue, e.g. hsk1-u001
  --limit N           Cap the number of dialogues to process
  --dry-run           Report files/characters/cost; no network, no writes
  --concurrency N     Parallel synthesis jobs (default ${DEFAULT_CONCURRENCY})
  --force             Re-synthesise files that already exist
  -h, --help          Show this help

Environment:
  AZURE_SPEECH_KEY + AZURE_SPEECH_REGION  (preferred)
  ELEVENLABS_API_KEY                      (fallback; Azure voice names are
                                           mapped by lib/audio/tts.ts)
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
// Corpus loading and casting
// ---------------------------------------------------------------------------

function readCorpus(bandFilter?: number): DialogueWithBand[] {
  const out: DialogueWithBand[] = [];
  for (const band of BANDS) {
    if (bandFilter !== undefined && band !== bandFilter) continue;
    const file = path.join(DIALOGUE_DIR, `hsk${band}.json`);
    if (!fs.existsSync(file)) continue;

    let parsed: CorpusFile;
    try {
      parsed = JSON.parse(fs.readFileSync(file, "utf8")) as CorpusFile;
    } catch (error) {
      throw new Error(
        `Could not parse ${path.relative(ROOT, file)}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }

    for (const dialogue of parsed.dialogues ?? []) {
      const unitId = typeof dialogue.unitId === "string" ? dialogue.unitId : "";
      if (!unitId) continue;
      out.push({
        band,
        unitId,
        turns: Array.isArray(dialogue.turns) ? dialogue.turns : [],
      });
    }
  }
  return out;
}

/**
 * Two distinct talkers, chosen deterministically from `unitId`.
 *
 * The first two 32-bit words pick the pair; the third flips which speaker gets
 * which so A is not always the same voice. A collision is repaired with a
 * non-zero offset, so A and B can never share a voice.
 */
function castDialogue(unitId: string): [DialogueTalker, DialogueTalker] {
  const digest = createHash("sha1")
    .update(`dialogue-cast|${unitId}`, "utf8")
    .digest();
  const count = DIALOGUE_TALKERS.length;
  let a = digest.readUInt32BE(0) % count;
  let b = digest.readUInt32BE(4) % count;

  if (a === b) {
    b = (b + 1 + (digest.readUInt32BE(8) % (count - 1))) % count;
  }

  const flip = (digest.readUInt32BE(12) & 1) === 1;
  return flip
    ? [DIALOGUE_TALKERS[b], DIALOGUE_TALKERS[a]]
    : [DIALOGUE_TALKERS[a], DIALOGUE_TALKERS[b]];
}

function sha1(value: string): string {
  return createHash("sha1").update(value, "utf8").digest("hex");
}

/** `dialogue/<sha1>.mp3`, keyed by voice *and* text. */
function slugFor(text: string, voice: string): string {
  return `dialogue/${sha1(`dialogue-audio|zh|${voice}|${text}`)}.mp3`;
}

// ---------------------------------------------------------------------------
// Plan
// ---------------------------------------------------------------------------

interface FilePlan {
  /** `dialogue/<sha1>.mp3`, also the path under `public/audio`. */
  slug: string;
  absolute: string;
  url: string;
  text: string;
  voice: string;
  talker: string;
}

interface TurnPlan {
  key: string;
  unitId: string;
  turnIndex: number;
  speaker: DialogueSpeaker;
  text: string;
  voice: string;
  talker: string;
  slug: string;
  absolute: string;
  url: string;
}

interface Plan {
  dialogues: DialogueWithBand[];
  turns: TurnPlan[];
  files: Map<string, FilePlan>;
  skippedTurns: number;
  talkers: Set<string>;
}

function buildPlan(dialogues: DialogueWithBand[]): Plan {
  const turns: TurnPlan[] = [];
  const files = new Map<string, FilePlan>();
  const talkers = new Set<string>();
  let skippedTurns = 0;

  for (const dialogue of dialogues) {
    const [a, b] = castDialogue(dialogue.unitId);

    dialogue.turns.forEach((turn, turnIndex) => {
      const text = typeof turn.hanzi === "string" ? turn.hanzi.trim() : "";
      const speaker = turn.speaker === "B" ? "B" : turn.speaker === "A" ? "A" : null;
      if (!text || !speaker) {
        skippedTurns += 1;
        return;
      }

      const talker = speaker === "A" ? a : b;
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

      talkers.add(talker.voice);
      turns.push({
        key: dialogueTurnKey(dialogue.unitId, turnIndex),
        unitId: dialogue.unitId,
        turnIndex,
        speaker,
        text,
        voice: talker.voice,
        talker: talker.id,
        slug,
        absolute,
        url,
      });
    });
  }

  return { dialogues, turns, files, skippedTurns, talkers };
}

// ---------------------------------------------------------------------------
// Manifest
// ---------------------------------------------------------------------------

const EMPTY_MANIFEST: DialogueAudioManifest = {
  generatedAt: "",
  provider: "unknown",
  talkers: {},
  entries: {},
};

function readManifest(): DialogueAudioManifest {
  try {
    const raw = JSON.parse(
      fs.readFileSync(MANIFEST_PATH, "utf8"),
    ) as Partial<DialogueAudioManifest>;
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
    // Missing or corrupt: start empty. The full corpus rebuilds every entry.
  }
  return { ...EMPTY_MANIFEST, entries: {}, talkers: {} };
}

function writeManifest(manifest: DialogueAudioManifest): void {
  fs.mkdirSync(path.dirname(MANIFEST_PATH), { recursive: true });
  fs.writeFileSync(
    MANIFEST_PATH,
    `${JSON.stringify(manifest, null, 2)}\n`,
    "utf8",
  );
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
  fallback: DialogueAudioManifest["talkers"],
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

  let dialogues = readCorpus(options.band);
  if (options.unit) dialogues = dialogues.filter((item) => item.unitId === options.unit);

  if (dialogues.length === 0) {
    const scope = options.unit
      ? `dialogue "${options.unit}"${options.band ? ` in band ${options.band}` : ""}`
      : options.band
        ? `band ${options.band}`
        : "the dialogue corpus";
    console.error(`No dialogues found for ${scope}.`);
    process.exitCode = 1;
    return;
  }

  if (options.limit !== undefined) dialogues = dialogues.slice(0, options.limit);

  const plan = buildPlan(dialogues);
  const totalFiles = plan.files.size;

  console.log("Dialogue audio pre-generation");
  console.log(`  dialogues:       ${formatNumber(plan.dialogues.length)}`);
  console.log(
    `  turns:           ${formatNumber(plan.turns.length)}` +
      (plan.skippedTurns > 0 ? ` (${plan.skippedTurns} malformed skipped)` : ""),
  );
  console.log(`  unique files:    ${formatNumber(totalFiles)} (by text + voice)`);
  console.log(`  talkers:         ${formatNumber(plan.talkers.size)} of ${DIALOGUE_TALKERS.length}`);

  if (plan.turns.length === 0) {
    console.log("  nothing to do: no turn carries hanzi and a speaker.");
    return;
  }

  const characters = characterCount(plan.files);
  const estimatedCost = estimateCostUsd(characters);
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
  console.log(`  characters:      ${formatNumber(characters)} (unique)`);
  console.log(
    `  estimated cost:  ${formatMoney(estimatedCost)} at $${COST_PER_MILLION_CHARS}/1M characters`,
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
      "To inspect the job without keys: npx tsx scripts/generate-dialogue-audio.ts --dry-run",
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

  // Rebuild entries for every planned turn that now has a file, preserving
  // entries from other runs only when their file still exists. A manifest that
  // points at a missing mp3 is worse than no entry at all.
  const previous = readManifest();
  const entries: Record<string, DialogueAudioEntry> = {};
  for (const [key, entry] of Object.entries(previous.entries)) {
    if (parseDialogueTurnKey(key) && fileOnDisk(entry.file)) entries[key] = entry;
  }

  let missingTurns = 0;
  const usedVoices = new Set<string>();

  for (const turn of plan.turns) {
    let bytes: number;
    try {
      bytes = fs.statSync(turn.absolute).size;
    } catch {
      missingTurns += 1;
      continue;
    }
    if (bytes <= 0) {
      missingTurns += 1;
      continue;
    }
    usedVoices.add(turn.voice);
    entries[turn.key] = {
      lang: "zh",
      text: turn.text,
      file: turn.url,
      bytes,
      voice: turn.voice,
      talker: turn.talker,
      speaker: turn.speaker,
    };
  }

  // Talkers: roster order first, then any voice a previous run left behind.
  // The roster is derived from every entry the manifest keeps, not only from
  // the turns a --unit/--band filter planned: a filtered run must not shrink
  // the roster the rest of the corpus still needs.
  const manifestVoices = new Set<string>(usedVoices);
  for (const entry of Object.values(entries)) manifestVoices.add(entry.voice);

  const talkers: DialogueAudioManifest["talkers"] = {};
  for (const item of DIALOGUE_TALKERS) {
    if (manifestVoices.has(item.voice)) {
      talkers[item.voice] = { gender: item.gender, label: item.label };
    }
  }
  for (const voice of manifestVoices) {
    if (!talkers[voice]) talkers[voice] = talkerMetadata(voice, previous.talkers);
  }

  const manifest: DialogueAudioManifest = {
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
      (missingTurns > 0 ? `, ${missingTurns} turn(s) without a file` : "") +
      ".",
  );
  console.log(
    `Manifest: ${path.relative(ROOT, MANIFEST_PATH)} ` +
      `(${formatNumber(Object.keys(entries).length)} entries, ` +
      `${formatNumber(manifestFiles.size)} files, ` +
      `${formatBytes(manifestBytes)}, ${formatNumber(Object.keys(talkers).length)} talkers)`,
  );

  if (failed > 0 || missingTurns > 0) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(`generate:dialogue-audio failed: ${errorMessage(error)}`);
  process.exitCode = 1;
});
