#!/usr/bin/env node
/**
 * Four-tone, six-voice pre-generation for `sound.tones-talkers`.
 *
 *   npx tsx scripts/generate-tone-voices.ts [--syllables 16] [--dry-run]
 *       [--concurrency 4] [--force]
 *
 * The milestone asks for "80%+ on 4-option tone identification across at least
 * six unfamiliar talkers". Both halves of that need audio the corpus did not
 * have:
 *
 *   - *4-option* means the learner hears one syllable and chooses among all
 *     four tones. A minimal contrast pair only ever offers two, so it has a 50%
 *     guessing floor and cannot distinguish hearing from halving the odds.
 *   - *six unfamiliar talkers* means the same syllable in several voices, not
 *     one narrator rendered once.
 *
 * So this script picks syllables whose four tones all exist as taught characters
 * (104 of the corpus's 959 one-syllable keys qualify), and renders each in all
 * four tones with every talker. Because all four tones are present for every
 * syllable, the four options are equally likely — the prior is uniform by
 * construction, not by luck.
 *
 * Output:
 *   public/audio/tone-voices/<sha1>.mp3
 *   content/generated/tone-voices.json
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import {
  COST_PER_MILLION_CHARS,
  estimateCostUsd,
  pickProvider,
  type TtsProvider,
} from "@/lib/audio/tts";
import { DIALOGUE_TALKERS, type DialogueTalker } from "@/lib/audio/dialogue-audio";
import { buildMinimalPairIndex, type TonePairItem } from "@/lib/drills/minimal-pairs";

const ROOT = process.cwd();
const AUDIO_DIR = path.join(ROOT, "public", "audio", "tone-voices");
const MANIFEST_PATH = path.join(ROOT, "content", "generated", "tone-voices.json");

const SEED = 20261128;
const DEFAULT_SYLLABLES = 16;
const MAX_ATTEMPTS = 3;

/** Six talkers, three female and three male, from the dialogue roster. */
const TALKER_IDS = [
  "xiaoxiao",
  "xiaoyi",
  "xiaochen",
  "yunxi",
  "yunyang",
  "yunjian",
] as const;

const TALKERS: DialogueTalker[] = TALKER_IDS.map((id) => {
  const found = DIALOGUE_TALKERS.find((talker) => talker.id === id);
  if (!found) throw new Error(`Tone talker roster is missing "${id}".`);
  return found;
});

interface Options {
  syllables: number;
  dryRun: boolean;
  concurrency: number;
  force: boolean;
  help: boolean;
}

const HELP = `Four-tone, six-voice pre-generation

Usage:
  npx tsx scripts/generate-tone-voices.ts [options]

Options:
  --syllables N      Syllables to render, all four tones x six talkers
                     (default ${DEFAULT_SYLLABLES})
  --dry-run          Report files/characters/cost; no network, no writes
  --concurrency N    Parallel synthesis jobs (default 4)
  --force            Re-synthesise files that already exist
  -h, --help         Show this help

Environment:
  AZURE_SPEECH_KEY + AZURE_SPEECH_REGION  (preferred)
  ELEVENLABS_API_KEY                      (fallback)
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
    syllables: DEFAULT_SYLLABLES,
    dryRun: false,
    concurrency: 4,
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
      case "--syllables":
        options.syllables = parseInteger("--syllables", takeValue());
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

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleInPlace<T>(values: T[], random: () => number): T[] {
  for (let index = values.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    const held = values[index];
    values[index] = values[swap];
    values[swap] = held;
  }
  return values;
}

function sha1(value: string): string {
  return createHash("sha1").update(value, "utf8").digest("hex");
}

function slugFor(text: string, voice: string): string {
  return `tone-voices/${sha1(`tone-voices|zh|${voice}|${text}`)}.mp3`;
}

interface SyllablePlan {
  plain: string;
  band: number;
  tones: Array<{
    tone: 1 | 2 | 3 | 4;
    hanzi: string;
    pinyin: string;
    gloss: string;
  }>;
}

/**
 * Syllables kept in the manifest on every run, whatever the selection sort
 * says.
 *
 * `ma` is the canonical demonstration of tone in Mandarin: 妈 mother, 麻 hemp,
 * 马 horse, 骂 to scold. None of the four is frequent enough in HSK 1 to win
 * the sort, but that is exactly why the lesson needs them — four meanings that
 * differ only in pitch is the whole point of tone, and a beginner needs to hear
 * the set before any test. The entries are authored rather than derived so the
 * gloss shown under each character is the one a lesson wants to say out loud.
 */
const CURATED_SYLLABLES: SyllablePlan[] = [
  {
    plain: "ma",
    band: 1,
    tones: [
      { tone: 1, hanzi: "妈", pinyin: "mā", gloss: "mother" },
      { tone: 2, hanzi: "麻", pinyin: "má", gloss: "hemp; numb" },
      { tone: 3, hanzi: "马", pinyin: "mǎ", gloss: "horse" },
      { tone: 4, hanzi: "骂", pinyin: "mà", gloss: "to scold" },
    ],
  },
];

/** Curated syllables first, then the sorted selection, de-duplicated by sound. */
function withCurated(plans: SyllablePlan[]): SyllablePlan[] {
  const seen = new Set(plans.map((plan) => plan.plain));
  const curated = CURATED_SYLLABLES.filter((plan) => !seen.has(plan.plain));
  return [...curated, ...plans];
}

/**
 * Pick syllables whose four tones are all taught, easiest band first.
 *
 * A syllable missing one tone is unusable: the drill offers all four options, so
 * a tone the corpus never speaks would be a free elimination.
 */
function selectSyllables(wanted: number): SyllablePlan[] {
  const index = buildMinimalPairIndex();
  const plans: SyllablePlan[] = [];

  for (const [plain, items] of index) {
    const one = items.filter((item) => item.tones.length === 1);
    if (one.length === 0) continue;
    const byTone = new Map<number, TonePairItem>();
    for (const item of one) {
      const tone = item.tones[0];
      if (tone < 1 || tone > 4) continue;
      const held = byTone.get(tone);
      // Prefer the representative that has a gloss: the drill shows one after
      // the answer, and an empty gloss reads as a mistake.
      if (!held || (!held.gloss && item.gloss)) byTone.set(tone, item);
    }
    if (byTone.size !== 4) continue;
    const flat = [...byTone.values()];
    plans.push({
      plain,
      band: Math.min(...flat.map((item) => item.band)),
      tones: [1, 2, 3, 4].map((tone) => {
        const item = byTone.get(tone)!;
        return {
          tone: tone as 1 | 2 | 3 | 4,
          hanzi: item.hanzi,
          pinyin: item.pinyin,
          gloss: item.gloss,
        };
      }),
    });
  }

  plans.sort((a, b) => {
    if (a.band !== b.band) return a.band - b.band;
    return a.plain.localeCompare(b.plain);
  });
  return plans.slice(0, wanted);
}

interface FilePlan {
  slug: string;
  absolute: string;
  url: string;
  text: string;
  voice: string;
  talker: string;
}

interface ToneVoiceClip {
  file: string;
  bytes: number;
}

interface ToneVoiceWord {
  tone: 1 | 2 | 3 | 4;
  hanzi: string;
  pinyin: string;
  gloss: string;
  audio: Record<string, ToneVoiceClip>;
}

interface ToneVoiceManifest {
  generatedAt: string;
  provider: string;
  seed: number;
  syllables: Array<{ plain: string; band: number; words: ToneVoiceWord[] }>;
  talkers: Record<string, { gender: string; label: string }>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
    for (;;) {
      const index = cursor;
      cursor += 1;
      if (index >= items.length) return;
      await worker(items[index]);
    }
  });
  await Promise.all(runners);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function main(): Promise<void> {
  loadDotEnv();
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(HELP);
    return;
  }

  const plans = withCurated(selectSyllables(options.syllables));
  if (plans.length === 0) {
    console.error("No four-tone syllables found; is content/generated populated?");
    process.exitCode = 1;
    return;
  }

  const files = new Map<string, FilePlan>();
  const manifest: ToneVoiceManifest = {
    generatedAt: new Date().toISOString(),
    provider: "azure",
    seed: SEED,
    syllables: [],
    talkers: Object.fromEntries(
      TALKERS.map((talker) => [
        talker.id,
        { gender: talker.gender, label: talker.label },
      ]),
    ),
  };

  for (const plan of plans) {
    const words: ToneVoiceWord[] = plan.tones.map((entry) => {
      const audio: Record<string, ToneVoiceClip> = {};
      for (const talker of TALKERS) {
        const slug = slugFor(entry.hanzi, talker.voice);
        if (!files.has(slug)) {
          files.set(slug, {
            slug,
            absolute: path.join(ROOT, "public", "audio", slug),
            url: `/audio/${slug}`,
            text: entry.hanzi,
            voice: talker.voice,
            talker: talker.id,
          });
        }
        audio[talker.id] = { file: `/audio/${slug}`, bytes: 0 };
      }
      return { ...entry, audio };
    });
    manifest.syllables.push({ plain: plan.plain, band: plan.band, words });
  }

  const planList = [...files.values()];
  const totalChars = planList.reduce(
    (total, file) => total + Array.from(file.text).length,
    0,
  );
  const estimatedCost = estimateCostUsd(totalChars);

  const missing = planList.filter((file) => {
    if (options.force) return true;
    try {
      return fs.statSync(file.absolute).size <= 0;
    } catch {
      return true;
    }
  });

  console.log("Tone voice pre-generation");
  console.log(`  syllables:       ${plans.length} (all four tones each)`);
  console.log(`  words:           ${plans.length * 4}`);
  console.log(`  talkers:         ${TALKERS.length} (${TALKERS.map((t) => t.label).join(", ")})`);
  console.log(`  unique clips:    ${planList.length} (by text + voice)`);
  console.log(`  missing clips:   ${missing.length}`);
  console.log(`  characters:      ${totalChars} (unique)`);
  console.log(
    `  estimated cost:  $${estimatedCost.toFixed(4)} at $${COST_PER_MILLION_CHARS}/1M characters`,
  );

  const provider = pickProvider();
  const configured = provider.name !== "none";
  console.log(`  provider:        ${configured ? provider.name : "none (not configured)"}`);

  if (options.dryRun) {
    console.log("\nDry run: nothing written.");
    return;
  }
  if (!configured) {
    console.error("\nNo TTS provider configured. Set AZURE_SPEECH_KEY + AZURE_SPEECH_REGION.");
    process.exitCode = 1;
    return;
  }
  if (missing.length === 0) {
    console.log("\nAll clips present; writing the manifest only.");
  }

  fs.mkdirSync(AUDIO_DIR, { recursive: true });
  let done = 0;
  let written = 0;
  const failures: string[] = [];

  await runPool(missing, options.concurrency, async (file) => {
    try {
      const audio = await synthesizeWithRetry(provider, file);
      fs.writeFileSync(file.absolute, audio);
      written += 1;
    } catch (error) {
      failures.push(`${file.slug}: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      done += 1;
      if (done % 25 === 0 || done === missing.length) {
        console.log(`  ${done}/${missing.length} synthesised`);
      }
    }
  });

  // Fill in byte sizes for every clip now on disk, including ones that were
  // kept from an earlier run.
  let totalBytes = 0;
  for (const file of planList) {
    try {
      const bytes = fs.statSync(file.absolute).size;
      totalBytes += bytes;
    } catch {
      // Left at 0: the run failed for this clip and it must not look complete.
    }
  }
  for (const syllable of manifest.syllables) {
    for (const word of syllable.words) {
      for (const [talker, clip] of Object.entries(word.audio)) {
        try {
          clip.bytes = fs.statSync(path.join(ROOT, "public", clip.file)).size;
        } catch {
          clip.bytes = 0;
          void talker;
        }
      }
    }
  }

  fs.mkdirSync(path.dirname(MANIFEST_PATH), { recursive: true });
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

  console.log("\nDone");
  console.log(`  written:         ${written}`);
  console.log(`  failures:        ${failures.length}`);
  for (const failure of failures.slice(0, 10)) console.log(`    ${failure}`);
  console.log(`  total bytes:     ${formatBytes(totalBytes)}`);
  console.log(`  manifest:        ${path.relative(ROOT, MANIFEST_PATH)}`);

  if (failures.length > 0) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(
    `generate:tone-voices failed: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 1;
});
