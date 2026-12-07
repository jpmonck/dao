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
 * ## Why each tone is cut out of a four-tone phrase
 *
 * Rendering a bare character (`妈`) and asking Azure for its tone does not work
 * for a large part of the roster. Measured on `妈 má 马 mà` with the repo's own
 * pitch tracker:
 *
 *   - Xiaochen returned four near-identical falling contours (−4.0 −1.3 −2.8
 *     −6.5 st); Yunjian returned four falling contours too (−17.2 −5.1 −5.2
 *     −6.0 st), so T2 and T3 were 0.3 DTW apart — the same sound twice.
 *   - No male voice produced a level T1 or a dipping T3 on a bare syllable, at
 *     any of rate 1.0 / 0.8 / 0.7, and the same was true in a punctuation
 *     carrier (`这是妈。`).
 *
 * The same syllables spoken *inside* one utterance keep their contours. So the
 * generator now asks for the whole quartet once — `妈，麻，马，骂。` — and cuts it
 * into four clips with `lib/audio/quartet-cut.ts`. That also makes the four
 * clips of a quartet one recording: same voice, same level, same take, only the
 * tone differs, which is what the drill is asking the learner to compare.
 *
 * The roster is six voices whose cut quartets were measured to separate on all
 * four tones (each at least 2.5 semitones from the next): Xiaoshuang 385 Hz,
 * Xiaoxiao 317, Xiaozhen 240, Xiaorui 205, Yunxi 160, Yunhao 110. Voices that
 * collapsed (Xiaochen, Yunjian) or would not cut (Yunyang) are not in it.
 *
 * If a quartet will not cut — a voice that runs its syllables together — the
 * clip falls back to the bare character and the run prints a warning. The
 * manifest never references a file that was not written.
 *
 * Output:
 *   public/audio/tone-voices/<sha1>.mp3
 *   content/generated/tone-voices.json
 */

import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  COST_PER_MILLION_CHARS,
  estimateCostUsd,
  pickProvider,
  type TtsProvider,
} from "@/lib/audio/tts";
import type {
  ToneVoiceManifest as ToneVoiceManifestShared,
  ToneVoiceTake,
  ToneVoiceWord,
  ToneVoiceWordEntry,
} from "@/lib/audio/tone-voices";
import { DIALOGUE_TALKERS } from "@/lib/audio/dialogue-audio";
import { cutQuartet, encodeWavPcm16, trimToVoiced } from "@/lib/audio/quartet-cut";
import { readToneShape } from "@/lib/audio/tone-shape-audio";
import { applyRegister, matchesTone, quartetScore, type ShapeReading } from "@/lib/audio/tone-shape";
import { decodeWavToMonoFloat32 } from "@/lib/pronunciation/tone-scorer";
import { buildMinimalPairIndex, type TonePairItem } from "@/lib/drills/minimal-pairs";

const ROOT = process.cwd();
const AUDIO_DIR = path.join(ROOT, "public", "audio", "tone-voices");
const MANIFEST_PATH = path.join(ROOT, "content", "generated", "tone-voices.json");
/**
 * Clips that fell back to a bare character, as `talker|tone|text`.
 *
 * Persisted because a run only learns about fallbacks it renders: a second run
 * over existing files would otherwise write a manifest with the flags erased.
 */
const FALLBACK_LOG_PATH = path.join(ROOT, "content", "generated", "tone-voice-fallbacks.json");

function readFallbackLog(): string[] {
  try {
    const raw: unknown = JSON.parse(fs.readFileSync(FALLBACK_LOG_PATH, "utf8"));
    if (!Array.isArray(raw)) return [];
    return raw.filter((entry): entry is string => typeof entry === "string" && entry.includes("|"));
  } catch {
    return [];
  }
}

function writeFallbackLog(keys: Iterable<string>): void {
  const list = [...keys].sort();
  fs.mkdirSync(path.dirname(FALLBACK_LOG_PATH), { recursive: true });
  fs.writeFileSync(FALLBACK_LOG_PATH, `${JSON.stringify(list, null, 2)}\n`, "utf8");
}

/**
 * What each talker's take measured, as `plain|talker` -> verdict.
 *
 * Persisted for the same reason the fallback flags are: a run only measures the
 * quartets it renders, so a later run over existing files would otherwise write
 * a manifest with no record of what was chosen and why.
 */
const TAKE_LOG_PATH = path.join(ROOT, "content", "generated", "tone-voice-takes.json");

function readTakeLog(): Map<string, ToneVoiceTake> {
  const takes = new Map<string, ToneVoiceTake>();
  try {
    const raw: unknown = JSON.parse(fs.readFileSync(TAKE_LOG_PATH, "utf8"));
    if (typeof raw !== "object" || raw === null) return takes;
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      const take = value as Partial<ToneVoiceTake>;
      if (typeof take?.carrier !== "string" || typeof take?.matched !== "number") continue;
      takes.set(key, {
        carrier: take.carrier,
        matched: take.matched,
        shapes: typeof take.shapes === "string" ? take.shapes : "",
      });
    }
  } catch {
    // No log yet is a valid state: the next render fills it.
  }
  return takes;
}

function writeTakeLog(takes: Map<string, ToneVoiceTake>): void {
  const ordered: Record<string, ToneVoiceTake> = {};
  for (const key of [...takes.keys()].sort()) ordered[key] = takes.get(key)!;
  fs.mkdirSync(path.dirname(TAKE_LOG_PATH), { recursive: true });
  fs.writeFileSync(TAKE_LOG_PATH, `${JSON.stringify(ordered, null, 2)}\n`, "utf8");
}

/** Word entries from the manifest already on disk, or an empty list. */
function readExistingManifestWords(): ToneVoiceWordEntry[] {
  try {
    const raw: unknown = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
    if (typeof raw !== "object" || raw === null) return [];
    const words = (raw as Record<string, unknown>).words;
    return Array.isArray(words) ? (words as ToneVoiceWordEntry[]) : [];
  } catch {
    return [];
  }
}
/**
 * Native rate of the synthesiser's MP3 (`audio-24khz-48kbitrate-mono-mp3`).
 *
 * Decoding at the file's own rate means the pitch tracker reads what was
 * recorded, not a resample of it, and `measure-tone-shape.ts` measures at the
 * same rate — the generator must optimise the number the report prints.
 */
const SAMPLE_RATE = 24_000;

const SEED = 20261128;
/**
 * Render scope default. The manifest is always complete (see `main`), so this
 * only decides how many syllables an unqualified run will synthesise.
 */
const DEFAULT_SYLLABLES = 104;
/**
 * Attempts per utterance.
 *
 * Higher than it looks necessary because throttling is not a failure to retry
 * quickly: a run with three attempts and sub-second backoff lost 7,060 of roughly
 * 8,000 utterances to `fetch failed` and `operation aborted due to timeout`, and
 * every lost utterance is a take that keeps a verdict measured before the tracker
 * was fixed.
 */
const MAX_ATTEMPTS = 5;

/** Wait before retry `attempt`, longer when the provider is rate limiting. */
function retryDelayMs(attempt: number, error: unknown): number {
  const message = error instanceof Error ? error.message : String(error);
  const throttled = /429|too many|quota|throttl|timeout|aborted/i.test(message);
  const base = throttled ? 4000 : 500;
  return base * 2 ** (attempt - 1) + Math.round(Math.random() * 250);
}

interface ToneTalker {
  id: string;
  voice: string;
  gender: "female" | "male";
  label: string;
}

/**
 * Six talkers, four female and two male, in six distinct pitch registers.
 *
 * Chosen by measurement, not by taste. Each voice was asked for `妈，麻，马，骂。`,
 * the quartet was cut into four clips, and the four contours were tracked:
 * these six return a level T1, a rising T2, a dipping T3 and a falling T4. The
 * voices that failed are listed in the header.
 *
 * Xiaoshuang, Xiaorui and Yunhao are not in `DIALOGUE_TALKERS`; they are added
 * here because the dialogue roster's male voices cannot realise citation tones.
 */
const TONE_TALKERS: readonly ToneTalker[] = [
  { id: "xiaoshuang", voice: "zh-CN-XiaoshuangNeural", gender: "female", label: "Xiaoshuang" },
  { id: "xiaoxiao", voice: "zh-CN-XiaoxiaoNeural", gender: "female", label: "Xiaoxiao" },
  { id: "xiaozhen", voice: "zh-CN-XiaozhenNeural", gender: "female", label: "Xiaozhen" },
  { id: "xiaorui", voice: "zh-CN-XiaoruiNeural", gender: "female", label: "Xiaorui" },
  { id: "yunxi", voice: "zh-CN-YunxiNeural", gender: "male", label: "Yunxi" },
  { id: "yunhao", voice: "zh-CN-YunhaoNeural", gender: "male", label: "Yunhao" },
];

// Every id must name the Azure voice the dialogue roster would give it, so the
// two corpora cannot drift apart on a voice name.
for (const talker of TONE_TALKERS) {
  const shared = DIALOGUE_TALKERS.find((entry) => entry.id === talker.id);
  if (shared && shared.voice !== talker.voice) {
    throw new Error(`Tone talker "${talker.id}" disagrees with the dialogue roster.`);
  }
}

interface Options {
  syllables: number;
  dryRun: boolean;
  concurrency: number;
  force: boolean;
  help: boolean;
  /** Leave the two-syllable word clips alone, e.g. to re-derive syllable flags. */
  skipWords: boolean;
  /** Trim padding from word clips already on disk; no synthesis, no network. */
  retrimWords: boolean;
  /**
   * Re-measure clips already on disk and refresh the take log from them. No
   * synthesis, no network — used when the measurement itself changed, so that a
   * recorded verdict stops describing a tracker that no longer exists.
   */
  remeasure: boolean;
  /**
   * Try carrier variants when a take's third tone does not dip, and keep the
   * best-measuring take. Off only for a deliberate byte-identical re-render.
   */
  measureCarriers: boolean;
  /** Only render these tone-stripped syllables, e.g. `--only ma,ni`. */
  only: Set<string> | null;
}

const HELP = `Four-tone, six-voice pre-generation

Usage:
  npx tsx scripts/generate-tone-voices.ts [options]

Options:
  --syllables N      Syllables to render, all four tones x six talkers
                     (default ${DEFAULT_SYLLABLES}); the manifest always lists
                     every syllable the corpus can drill
  --dry-run          Report files/characters/cost; no network, no writes
  --concurrency N    Parallel synthesis jobs (default 4)
  --force            Re-synthesise files that already exist
  --skip-words       Leave the two-syllable word clips untouched
  --retrim-words     Trim padding from word clips on disk; no synthesis
  --remeasure        Re-measure clips on disk and refresh the take log; no
                     synthesis, no network
  --no-measure-carriers
                     Render the plain list only, without trying variants
  --only A,B         Only render these tone-stripped syllables (ma,ni,...)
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
    skipWords: false,
    retrimWords: false,
    remeasure: false,
    measureCarriers: true,
    only: null,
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
      case "--skip-words":
        options.skipWords = true;
        break;
      case "--retrim-words":
        options.retrimWords = true;
        break;
      case "--no-measure-carriers":
        options.measureCarriers = false;
        break;
      case "--remeasure":
        options.remeasure = true;
        break;
      case "--only":
        options.only = new Set(
          takeValue()
            .split(",")
            .map((entry) => entry.trim().toLowerCase())
            .filter((entry) => entry.length > 0),
        );
        if (options.only.size === 0) throw new Error("--only needs at least one syllable.");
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

/**
 * Slug for one tone of a quartet.
 *
 * The key names the quartet and the tone index rather than the bare character,
 * because the file is a slice of that utterance: two voices asked for the same
 * character produce different audio, and the same voice asked for the same
 * character inside a quartet produces a different contour.
 */
function slugFor(quartet: string, tone: number, voice: string): string {
  return `tone-voices/${sha1(`tone-voices|zh|${voice}|${quartet}|${tone}`)}.mp3`;
}

/**
 * Clip name for a whole-word recording.
 *
 * A separate hash namespace from the syllable clips: the same two characters
 * can be a syllable pair *and* appear in a list, and the two files are made
 * differently, so they must not share a name.
 */
function slugForWord(word: string, voice: string): string {
  return `tone-voices/${sha1(`tone-words|zh|${voice}|${word}`)}.mp3`;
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

/**
 * Curated syllables first, and they win over a derived plan for the same sound.
 *
 * The earlier version kept the derived plan and dropped the curated one, which
 * was invisible until the selection grew wide enough to include `ma`: the
 * manifest then lost its authored glosses (`mother`, `hemp; numb`) and the
 * first-tones lesson rendered four characters with one meaning missing.
 */
function withCurated(plans: SyllablePlan[]): SyllablePlan[] {
  const curated = new Set(CURATED_SYLLABLES.map((plan) => plan.plain));
  return [...CURATED_SYLLABLES, ...plans.filter((plan) => !curated.has(plan.plain))];
}

/**
 * Pick syllables whose four tones are all taught, easiest band first.
 *
 * A syllable missing one tone is unusable for the *four-option* drill: it offers
 * all four options, so a tone the corpus never speaks would be a free
 * elimination. The minimal-pair drill has no such constraint — it compares two
 * tones — so those syllables are collected separately by
 * `selectPartialSyllables` and written to the manifest's `partial` array.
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
    plans.push(planFrom(plain, byTone));
  }

  plans.sort(byBandThenSound);
  return plans.slice(0, wanted);
}

/** One plan for each of the tones a syllable actually has, two or three of them. */
function selectPartialSyllables(complete: ReadonlySet<string>): SyllablePlan[] {
  const index = buildMinimalPairIndex();
  const plans: SyllablePlan[] = [];

  for (const [plain, items] of index) {
    if (complete.has(plain)) continue;
    const one = items.filter((item) => item.tones.length === 1);
    if (one.length === 0) continue;
    const byTone = new Map<number, TonePairItem>();
    for (const item of one) {
      const tone = item.tones[0];
      if (tone < 1 || tone > 4) continue;
      const held = byTone.get(tone);
      if (!held || (!held.gloss && item.gloss)) byTone.set(tone, item);
    }
    if (byTone.size < 2 || byTone.size >= 4) continue;
    plans.push(planFrom(plain, byTone));
  }

  plans.sort(byBandThenSound);
  return plans;
}

function planFrom(plain: string, byTone: Map<number, TonePairItem>): SyllablePlan {
  const tones = [...byTone.keys()].sort((a, b) => a - b);
  const flat = [...byTone.values()];
  return {
    plain,
    band: Math.min(...flat.map((item) => item.band)),
    tones: tones.map((tone) => {
      const item = byTone.get(tone)!;
      return {
        tone: tone as 1 | 2 | 3 | 4,
        hanzi: item.hanzi,
        pinyin: item.pinyin,
        gloss: item.gloss,
      };
    }),
  };
}

function byBandThenSound(a: SyllablePlan, b: SyllablePlan): number {
  if (a.band !== b.band) return a.band - b.band;
  return a.plain.localeCompare(b.plain);
}

/**
 * Two-syllable words for the pair drill's sequence mode.
 *
 * Unlike a single syllable, a word needs no cutting: the whole utterance *is*
 * the prompt, so whatever the voice says becomes the clip and there is no
 * boundary to get wrong. That is why this half of the drill needs no
 * segmentation research — only a contour check, which `scripts/verify-tone-clips.ts`
 * performs.
 */
interface WordPlan {
  hanzi: string;
  pinyin: string;
  plain: string;
  tones: Array<1 | 2 | 3 | 4>;
  band: number;
}

function selectTwoSyllableWords(bands?: ReadonlySet<number>): WordPlan[] {
  const index = buildMinimalPairIndex();
  const words: WordPlan[] = [];
  const seen = new Set<string>();

  for (const [, items] of index) {
    for (const item of items) {
      if (item.tones.length !== 2) continue;
      if (item.hanzi.length !== 2) continue;
      if (bands && !bands.has(item.band)) continue;
      // Keyed by the written word: the clip must speak exactly these two
      // characters, so the hanzi is the only safe identity.
      if (seen.has(item.hanzi)) continue;
      const tones = item.tones.filter(
        (tone): tone is 1 | 2 | 3 | 4 => tone >= 1 && tone <= 4,
      );
      if (tones.length !== 2) continue;
      seen.add(item.hanzi);
      words.push({
        hanzi: item.hanzi,
        pinyin: item.pinyin,
        plain: item.plain,
        tones,
        band: item.band,
      });
    }
  }

  words.sort((a, b) => {
    if (a.band !== b.band) return a.band - b.band;
    return a.hanzi.localeCompare(b.hanzi);
  });
  return words;
}

interface ClipPlan {
  slug: string;
  absolute: string;
  url: string;
  /** The bare character, used by the fallback when a quartet will not cut. */
  text: string;
  voice: string;
  talker: string;
  tone: 1 | 2 | 3 | 4;
}

interface QuartetPlan {
  talker: ToneTalker;
  /** Tone-stripped pinyin of the syllable, the key takes are logged under. */
  plain: string;
  /** `妈，麻，马，骂。` — one utterance, four tones. */
  text: string;
  clips: ClipPlan[];
}

/** One utterance that can supply one or more of a quartet's tones. */
interface CarrierCandidate {
  label: string;
  text: string;
  /** How many items the utterance is cut into (1 = a whole utterance). */
  count: number;
  /** Tone → item index, in the order the clips are produced. */
  slots: Array<{ tone: number; index: number }>;
}

/**
 * Carrier variants for one quartet, best-known first.
 *
 * The plain list is the baseline and stays the tie-breaker, because it is the
 * citation order the learner is being taught. A third tone in non-final list
 * position, though, is a *half*-third tone: it falls to low and never rises, so
 * `马` measures as falling in 48% of the shipped clips and sounds like `骂`. That
 * is the drill's largest confusion and it is the audio's fault, not the ear's.
 *
 * Measured on 马 across the six voices, third-tones by carrier: plain 1 of 6,
 * `马呢` 6 of 6, `马啊` 4, `马哟` 4, `马呀` 3, `马哇` 3, `马儿` 1. A syllable spoken
 * alone as `马呢。` dips in 5 of 6, which is why the last candidate is the third
 * syllable on its own: phrase-final position is where the full contour is
 * obligatory, and 呢 keeps the syllable from being a clipped citation form.
 *
 * No single carrier is best for every syllable in every voice, so these are
 * candidates that get measured rather than a replacement that gets asserted.
 */
function carrierCandidates(
  tones: ReadonlyArray<{ hanzi: string; tone: number }>,
): CarrierCandidate[] {
  const hanzi = tones.map((entry) => entry.hanzi);
  // A partial syllable has two or three tones, not four, and the utterance is
  // cut into that many pieces — so the slots come from the plan's own tones.
  // Assuming four read past the end of the clip array and crashed the run.
  const all = tones.map((entry, index) => ({ tone: entry.tone, index }));
  const candidates: CarrierCandidate[] = [
    { label: "plain", text: `${hanzi.join("，")}。`, count: tones.length, slots: all },
  ];

  const third = tones.findIndex((entry) => entry.tone === 3);
  if (third >= 0) {
    for (const particle of ["呢", "啊", "呀"]) {
      const lengthened = [...hanzi];
      lengthened[third] = `${lengthened[third]}${particle}`;
      candidates.push({
        label: `t3+${particle}`,
        text: `${lengthened.join("，")}。`,
        count: tones.length,
        slots: all,
      });
    }
    // The third syllable alone, followed by a neutral particle: one utterance,
    // one clip. It supplies only the third tone, and the selection mixes it with
    // the list's other three when it is the only carrier that dips.
    candidates.push({
      label: "t3-final",
      text: `${hanzi[third]}呢。`,
      count: 1,
      slots: [{ tone: 3, index: 0 }],
    });
  }
  return candidates;
}

interface ToneVoiceClip {
  file: string;
  bytes: number;
}

/**
 * The manifest shape lives in `lib/audio/tone-voices.ts` and is imported rather
 * than re-declared: a second copy here is how the writer and the reader drift,
 * and the drift is invisible until a drill silently finds nothing.
 */
type ToneVoiceManifest = ToneVoiceManifestShared & { seed: number };

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function requireFfmpeg(): void {
  const probe = spawnSync("ffmpeg", ["-version"], { stdio: "ignore" });
  if (probe.status !== 0) {
    throw new Error(
      "ffmpeg is required to cut and encode the quartet audio. Install it (brew install ffmpeg).",
    );
  }
}

function ffmpeg(args: string[]): void {
  const result = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], {
    stdio: "inherit",
  });
  if (result.status !== 0) throw new Error(`ffmpeg failed: ${args.join(" ")}`);
}

/** Decode Azure's MP3 to 16 kHz mono PCM through a temp WAV. */
function decodeMp3(mp3: Uint8Array): Float32Array {
  const stamp = `${process.pid}-${Date.now()}-${Math.round(Math.random() * 1e6)}`;
  const source = path.join(os.tmpdir(), `dao-tone-src-${stamp}.mp3`);
  const wav = path.join(os.tmpdir(), `dao-tone-src-${stamp}.wav`);
  fs.writeFileSync(source, mp3);
  try {
    ffmpeg([
      "-i", source,
      "-ar", String(SAMPLE_RATE),
      "-ac", "1",
      "-sample_fmt", "s16",
      wav,
    ]);
    const decoded = decodeWavToMonoFloat32(fs.readFileSync(wav));
    if (!decoded) throw new Error("could not decode the synthesised clip");
    return decoded.samples;
  } finally {
    fs.rmSync(source, { force: true });
    fs.rmSync(wav, { force: true });
  }
}

function encodeMp3(samples: Float32Array): Uint8Array {
  const stamp = `${process.pid}-${Date.now()}-${Math.round(Math.random() * 1e6)}`;
  const wav = path.join(os.tmpdir(), `dao-tone-cut-${stamp}.wav`);
  const mp3 = path.join(os.tmpdir(), `dao-tone-cut-${stamp}.mp3`);
  fs.writeFileSync(wav, encodeWavPcm16(samples, SAMPLE_RATE));
  try {
    ffmpeg(["-i", wav, "-codec:a", "libmp3lame", "-b:a", "48k", "-ar", "24000", "-ac", "1", mp3]);
    return fs.readFileSync(mp3);
  } finally {
    fs.rmSync(wav, { force: true });
    fs.rmSync(mp3, { force: true });
  }
}

async function synthesizeWithRetry(
  provider: TtsProvider,
  text: string,
  voice: string,
): Promise<Uint8Array> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      const result = await provider.synthesize({ text, lang: "zh", voice, format: "mp3" });
      return result.audio;
    } catch (error) {
      lastError = error;
      if (attempt < MAX_ATTEMPTS) await sleep(retryDelayMs(attempt, error));
    }
  }
  throw lastError;
}

/**
 * Render one quartet: synthesise the four-tone phrase, cut it, write four clips.
 *
 * With `measureCarriers`, the phrase is rendered in up to four carriers — the
 * plain list and the third syllable lengthened with a particle — and each take is
 * measured on the bytes that will be written. Selection is:
 *
 *   1. a single take that reads correctly on all four tones, which keeps the
 *      quartet one recording (same voice, level and room) as designed; else
 *   2. the best-measuring clip *per tone*, which may mix takes.
 *
 * The second path exists because one voice can want a particle on the third tone
 * and a plain list on the second: requiring one carrier for all four means the
 * take that fixes 马 is rejected for spoiling 麻. Mixing is the lesser evil —
 * each clip stands alone, and a learner hears one clip per trial, never two clips
 * of the same syllable side by side.
 *
 * Returns the tones that had to fall back to a bare character, if any, plus what
 * the chosen clips measured.
 */
async function renderQuartet(
  provider: TtsProvider,
  plan: QuartetPlan,
  options: { measureCarriers: boolean },
): Promise<{
  fallback: number[];
  failures: string[];
  carrier: string;
  matched: number;
  shapes: Array<{ tone: number; shape: string }>;
}> {
  const failures: string[] = [];
  /** Candidates that produced audio; a network failure is not a cut failure. */
  let synthesised = 0;

  interface Take {
    label: string;
    /** Tone of each clip, in the order the clips were produced. */
    tones: number[];
    clips: Uint8Array[];
    readings: ShapeReading[];
  }
  const takes: Take[] = [];

  const tones = plan.clips.map((clip) => ({ hanzi: clip.text, tone: clip.tone }));
  const candidates: CarrierCandidate[] = options.measureCarriers
    ? carrierCandidates(tones)
    : [
        {
          label: "plain",
          text: plan.text,
          count: plan.clips.length,
          slots: plan.clips.map((clip, index) => ({ tone: clip.tone, index })),
        },
      ];

  /**
   * Clip options for each tone, in the order candidates were rendered.
   *
   * `raw` is the reading before register relabelling. It is kept because which
   * clip ends up in the final take is not known yet, and register only means
   * something relative to the clips that end up together — a level that was `low`
   * against its own candidate may be an ordinary first tone against the take that
   * was chosen.
   */
  const optionsForTone = new Map<
    number,
    Array<{ label: string; bytes: Uint8Array; reading: ShapeReading; raw: ShapeReading }>
  >();
  for (const clip of plan.clips) optionsForTone.set(clip.tone, []);

  for (const candidate of candidates) {
    let samples: Float32Array;
    try {
      const audio = await synthesizeWithRetry(provider, candidate.text, plan.talker.voice);
      samples = decodeMp3(audio);
    } catch (error) {
      failures.push(
        `${plan.talker.id} ${candidate.text}: ${error instanceof Error ? error.message : String(error)}`,
      );
      continue;
    }
    synthesised += 1;

    let regions: Array<{ from: number; to: number }> | null;
    if (candidate.count === 1) {
      const cut = trimToVoiced(samples, SAMPLE_RATE);
      regions = cut ? [cut] : null;
    } else {
      regions = cutQuartet(samples, SAMPLE_RATE, candidate.count);
    }
    if (!regions || regions.length !== candidate.count) continue;

    // Measure the bytes that will be written, not the in-memory slice they came
    // from. MP3 frames pad the start and end of a 300 ms clip, and that padding
    // moves the contour the tracker reads: a take that measured `dip,fall` on raw
    // samples measured `fall,unclear` once encoded. Measuring the decoder's
    // output and writing those same bytes is the only way the verdict describes
    // what a learner hears.
    const encoded = regions.map((region) => encodeMp3(samples.slice(region.from, region.to)));
    // Register is judged on the take, not the clip: a level has no height on its
    // own. `applyRegister` compares each clip's median pitch with the highest in
    // the same take, which is what turns a half-third tone from a miscounted
    // `level` into a correct `low`.
    const raw = encoded.map((clip) => readToneShape(decodeMp3(clip), SAMPLE_RATE));
    const readings = applyRegister(raw);

    const take: Take = {
      label: candidate.label,
      tones: candidate.slots.map((slot) => slot.tone),
      clips: candidate.slots.map((slot) => encoded[slot.index]),
      readings: candidate.slots.map((slot) => readings[slot.index]),
    };
    takes.push(take);

    if (process.env.DAO_DEBUG_TAKES) {
      console.log(
        `    ${plan.plain}/${plan.talker.id} ${candidate.label}: ${take.readings.map((r) => r.shape).join(",")}`,
      );
    }
    candidate.slots.forEach((slot) => {
      optionsForTone.get(slot.tone)?.push({
        label: candidate.label,
        bytes: encoded[slot.index],
        reading: readings[slot.index],
        raw: raw[slot.index],
      });
    });

    // Stop as soon as every tone has a clip measured as its own contour: one
    // more synthesis call cannot improve on that.
    const done = [...optionsForTone.entries()].every(([tone, choices]) =>
      choices.some((choice) => matchesTone(tone, choice.reading)),
    );
    if (done) break;
  }

  if (takes.length === 0) {
    // Two different failures, and conflating them corrupts the record.
    //
    // A quartet that synthesised but would not cut is a *fallback*: the bare
    // character is written and the drill should decline the clip. A quartet that
    // never reached the network is not — the files already on disk are untouched
    // and fine. Recording the second as the first once marked 413 healthy clips
    // "may be flat" after a burst of `fetch failed`, which teaches the drill to
    // skip audio that is correct.
    return {
      fallback: synthesised > 0 ? plan.clips.map((clip) => clip.tone) : [],
      failures,
      carrier: "none",
      matched: 0,
      shapes: [],
    };
  }

  const chosen = plan.clips.map((clip) => {
    const choices = optionsForTone.get(clip.tone) ?? [];
    return (
      choices.find((choice) => matchesTone(clip.tone, choice.reading)) ??
      choices[0] ?? {
        label: takes[0].label,
        bytes: takes[0].clips[0],
        reading: takes[0].readings[0],
        raw: takes[0].readings[0],
      }
    );
  });

  chosen.forEach((choice, index) => {
    const clip = plan.clips[index];
    fs.mkdirSync(path.dirname(clip.absolute), { recursive: true });
    fs.writeFileSync(clip.absolute, choice.bytes);
  });

  // Register is finally judged across the clips that now sit together, not across
  // the candidate each one came from. A mixed take draws its tones from different
  // utterances, so the reference that decided `low` for one of them was a
  // different highest tone: recorded as-is, the manifest described a set that was
  // never played, and a re-measure of the same files disagreed with it by 0.6
  // points.
  const finalReadings = applyRegister(chosen.map((choice) => choice.raw));

  const labels = [...new Set(chosen.map((choice) => choice.label))];
  return {
    fallback: [],
    failures,
    carrier: labels.length === 1 ? labels[0] : `mixed(${labels.join("+")})`,
    matched: plan.clips.filter((clip, index) => matchesTone(clip.tone, finalReadings[index])).length,
    shapes: plan.clips.map((clip, index) => ({ tone: clip.tone, shape: finalReadings[index].shape })),
  };
}

/** Bare-character render, used only when a quartet refuses to cut. */
async function renderBare(
  provider: TtsProvider,
  plan: QuartetPlan,
): Promise<string[]> {
  const failures: string[] = [];
  for (const clip of plan.clips) {
    try {
      const audio = await synthesizeWithRetry(provider, clip.text, clip.voice);
      fs.mkdirSync(path.dirname(clip.absolute), { recursive: true });
      fs.writeFileSync(clip.absolute, audio);
    } catch (error) {
      failures.push(
        `${clip.talker} ${clip.text}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  return failures;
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

/**
 * Trim the padding out of word clips already on disk.
 *
 * The first render wrote the synthesiser's bytes as they came, so those files
 * carry about a second of trailing silence each. Trimming them here rather than
 * re-synthesising costs nothing, needs no network, and is idempotent — running
 * it twice trims an already-trimmed clip to itself.
 */
async function retrimWordClips(): Promise<void> {
  requireFfmpeg();
  const manuscript = readExistingManifestWords();
  if (manuscript.length === 0) {
    console.error("No two-syllable words in the manifest; nothing to trim.");
    process.exitCode = 1;
    return;
  }
  let done = 0;
  let trimmed = 0;
  let before = 0;
  let after = 0;
  for (const word of manuscript) {
    for (const clip of Object.values(word.audio)) {
      const absolute = path.join(ROOT, "public", clip.file.replace(/^\//, ""));
      let bytes: Uint8Array;
      try {
        bytes = fs.readFileSync(absolute);
      } catch {
        continue;
      }
      before += bytes.length;
      const samples = decodeMp3(bytes);
      const cut = trimToVoiced(samples, SAMPLE_RATE);
      if (cut && (cut.from > 0 || cut.to < samples.length)) {
        const out = encodeMp3(samples.slice(cut.from, cut.to));
        if (out.length < bytes.length) {
          fs.writeFileSync(absolute, out);
          trimmed += 1;
          after += out.length;
        } else {
          after += bytes.length;
        }
      } else {
        after += bytes.length;
      }
      done += 1;
      if (done % 500 === 0) console.log(`  ${done} clips inspected`);
    }
  }
  console.log("\nDone");
  console.log(`  clips inspected: ${done}`);
  console.log(`  clips trimmed:   ${trimmed}`);
  console.log(`  size:            ${formatBytes(before)} -> ${formatBytes(after)}`);
  console.log("  manifest:        bytes changed; regenerate to record them");
}

function formatBytes(bytes: number): string {  if (bytes < 1024) return `${bytes} B`;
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
  if (options.retrimWords) {
    await retrimWordClips();
    return;
  }

  /**
   * The manifest is always written from the *whole* plan set, and `--syllables`
   * only narrows what gets rendered.
   *
   * Writing it from a narrowed set was a data-loss bug: a run of
   * `--syllables 16` rewrote the manifest to sixteen syllables and dropped the
   * other eighty-eight from the drill, with the clips still sitting on disk. The
   * drift is invisible at the console and obvious to a learner only as a drill
   * with half the prompts they used to have.
   */
  const plans = withCurated(selectSyllables(Number.MAX_SAFE_INTEGER));
  const scoped = new Set(plans.slice(0, options.syllables).map((plan) => plan.plain));
  if (plans.length === 0) {
    console.error("No four-tone syllables found; is content/generated populated?");
    process.exitCode = 1;
    return;
  }

  const quartets: QuartetPlan[] = [];
  const manifest: ToneVoiceManifest = {
    generatedAt: new Date().toISOString(),
    provider: "azure",
    seed: SEED,
    syllables: [],
    partial: [],
    talkers: Object.fromEntries(
      TONE_TALKERS.map((talker) => [
        talker.id,
        { gender: talker.gender, label: talker.label },
      ]),
    ),
  };

  /**
   * Render one plan as a spoken list cut into per-tone clips.
   *
   * The list length is the plan's own tone count (four for a quartet, two or
   * three for a partial), because the cut reads pauses between list items and
   * a count it was not told about would split the wrong place.
   */
  const compile = (plan: SyllablePlan) => {
    const words: ToneVoiceWord[] = plan.tones.map((entry) => {
      const audio: Record<string, ToneVoiceClip> = {};
      for (const talker of TONE_TALKERS) {
        audio[talker.id] = { file: "", bytes: 0 };
      }
      return { ...entry, audio };
    });

    const byTalker = new Map<string, QuartetPlan>();
    for (const talker of TONE_TALKERS) {
      const text = `${plan.tones.map((entry) => entry.hanzi).join("，")}。`;
      const clips: ClipPlan[] = plan.tones.map((entry) => {
        const slug = slugFor(text, entry.tone, talker.voice);
        return {
          slug,
          absolute: path.join(ROOT, "public", "audio", slug),
          url: `/audio/${slug}`,
          text: entry.hanzi,
          voice: talker.voice,
          talker: talker.id,
          tone: entry.tone,
        };
      });
      const quartet = { talker, plain: plan.plain, text, clips };
      byTalker.set(talker.id, quartet);
      quartets.push(quartet);
    }

    return {
      plain: plan.plain,
      band: plan.band,
      words: words.map((word) => {
        const audio: Record<string, ToneVoiceClip> = {};
        for (const talker of TONE_TALKERS) {
          const clip = byTalker
            .get(talker.id)!
            .clips.find((entry) => entry.tone === word.tone)!;
          audio[talker.id] = { file: clip.url, bytes: 0 };
        }
        return { ...word, audio };
      }),
    };
  };

  for (const plan of plans) manifest.syllables.push(compile(plan));

  // Two- and three-tone syllables, for the minimal-pair drill only.
  const complete = new Set(plans.map((plan) => plan.plain));
  const partialPlans = selectPartialSyllables(complete);
  const partialPlains = new Set(partialPlans.map((plan) => plan.plain));
  for (const plan of partialPlans) manifest.partial!.push(compile(plan));

  // Whole-word recordings for the pair drill's two-syllable mode. Each word is
  // one utterance per voice, written as-is: there is no list to cut, so the
  // only thing that can go wrong is the contour, which the verifier measures.
interface WordJob {
  absolute: string;
  text: string;
  voice: string;
  talker: string;
}

/**
 * Write a synthesised word after trimming its padding.
 *
 * Falls back to writing the raw audio if the trim finds nothing voiced: a clip
 * with dead air is worse than it should be, but an absent clip is worse than
 * that, because the drill then synthesises in the learner's own OS voice.
 */
function writeTrimmedWord(job: WordJob, audio: Uint8Array): void {
  fs.mkdirSync(path.dirname(job.absolute), { recursive: true });
  try {
    const samples = decodeMp3(audio);
    const cut = trimToVoiced(samples, SAMPLE_RATE);
    if (cut) {
      fs.writeFileSync(job.absolute, encodeMp3(samples.slice(cut.from, cut.to)));
      return;
    }
  } catch {
    /* fall through to the untrimmed bytes */
  }
  fs.writeFileSync(job.absolute, audio);
}
  const wordJobs: WordJob[] = [];
  const wordPlans = options.skipWords ? [] : selectTwoSyllableWords();
  // Keep the words already in the manifest when this run is not touching them:
  // writing an empty array would orphan every clip and make the drill synthesise.
  const previousWords = options.skipWords ? readExistingManifestWords() : null;
  manifest.words =
    previousWords ??
    wordPlans.map((word) => {
      const audio: Record<string, ToneVoiceClip> = {};
      for (const talker of TONE_TALKERS) {
        const slug = slugForWord(word.hanzi, talker.voice);
        audio[talker.id] = { file: `/audio/${slug}`, bytes: 0 };
        wordJobs.push({
          absolute: path.join(ROOT, "public", "audio", slug),
          text: word.hanzi,
          voice: talker.voice,
          talker: talker.id,
        });
      }
      return { ...word, audio };
    });

  const clipList = quartets.flatMap((quartet) => quartet.clips);
  const totalChars = quartets.reduce(
    (total, quartet) => total + Array.from(quartet.text).length,
    0,
  );
  // Words are billed too: a short estimate is a lie that shows up on the bill.
  const wordChars = wordPlans.reduce((total, word) => total + Array.from(word.hanzi).length, 0);
  const estimatedCost = estimateCostUsd(totalChars + wordChars);

  // Partials are always in scope: they are the pair drill's clips, they are not
  // part of the `--syllables` count, and leaving them out left 226 syllables
  // rendered but unmeasured.
  const wantedQuartet = (quartet: QuartetPlan): boolean => {
    if (options.only) return options.only.has(quartet.plain);
    return scoped.has(quartet.plain) || partialPlains.has(quartet.plain);
  };

  const needed = quartets.filter((quartet) => {
    if (!wantedQuartet(quartet)) return false;
    if (options.force) return true;
    return quartet.clips.some((clip) => {
      try {
        return fs.statSync(clip.absolute).size <= 0;
      } catch {
        return true;
      }
    });
  });

  const neededWords = wordJobs.filter((job) => {
    if (options.only) return false;
    if (options.force) return true;
    try {
      return fs.statSync(job.absolute).size <= 0;
    } catch {
      return true;
    }
  });

  const wordCount = (list: ReadonlyArray<{ words: unknown[] }>) =>
    list.reduce((total, entry) => total + entry.words.length, 0);

  console.log("Tone voice pre-generation");
  console.log(`  four-tone:       ${plans.length} syllables (usable by the 4-option drill)`);
  console.log(`  two/three-tone:  ${partialPlans.length} syllables (pair drill only)`);
  console.log(`  words:           ${wordCount(manifest.syllables) + wordCount(manifest.partial ?? [])}`);
  console.log(`  two-syllable:    ${wordPlans.length} words, spoken whole (pair drill only)`);
  console.log(`  talkers:         ${TONE_TALKERS.length} (${TONE_TALKERS.map((t) => t.label).join(", ")})`);
  console.log(`  utterances:      ${quartets.length + wordJobs.length} (list per talker, or one word)`);
  console.log(`  clips:           ${clipList.length + wordJobs.length}`);
  console.log(`  utterances to render: ${needed.length + neededWords.length}`);
  console.log(`  characters:      ${totalChars + wordPlans.reduce((t, w) => t + Array.from(w.hanzi).length, 0)} (unique utterance text)`);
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
  requireFfmpeg();
  if (needed.length === 0 && neededWords.length === 0) {
    console.log("\nAll clips present; writing the manifest only.");
  }

  fs.mkdirSync(AUDIO_DIR, { recursive: true });
  let done = 0;
  let written = 0;
  const failures: string[] = [];
  const fallbacks: string[] = [];
  /** `talker|tone|text` for every clip that fell back to a bare character. */
  const fallbackKeys = new Set<string>();
  // A run that renders nothing finds nothing, so the list is persisted rather
  // than re-derived: without this, a second run would erase the flags and start
  // teaching flat contours again. It is a property of the generation history,
  // so it is stored next to the manifest and read back on every run.
  for (const key of readFallbackLog()) fallbackKeys.add(key);
  const takes = readTakeLog();
  /** Quartets whose take never rendered, keyed `plain|talker`, for the log line. */
  const unmeasured: string[] = [];
  /** Takes where a lengthened syllable beat the plain list, for the summary. */
  const pickedVariants: string[] = [];

  if (options.remeasure) {
    // Refresh verdicts for takes that are already on disk. Needed when the
    // measurement changes rather than the audio: a stored verdict that was
    // computed by a tracker with a known flaw describes a file nobody has.
    const neededSet = new Set(needed);
    const stale = quartets.filter((quartet) => !neededSet.has(quartet));
    for (const quartet of stale) {
      const readings = applyRegister(
        quartet.clips.map((clip) =>
          readToneShape(decodeMp3(fs.readFileSync(clip.absolute)), SAMPLE_RATE),
        ),
      );
      const key = `${quartet.plain}|${quartet.talker.id}`;
      takes.set(key, {
        carrier: takes.get(key)?.carrier ?? "unknown",
        matched: quartet.clips.filter((clip, index) => matchesTone(clip.tone, readings[index])).length,
        shapes: readings.map((reading) => reading.shape).join(","),
      });
    }
    if (stale.length > 0) console.log(`  re-measured:     ${stale.length} takes from disk`);
  }

  await runPool(needed, options.concurrency, async (quartet) => {
    const rendered = await renderQuartet(provider, quartet, {
      measureCarriers: options.measureCarriers,
    });
    written += quartet.clips.length - rendered.fallback.length;
    failures.push(...rendered.failures);
    if (rendered.fallback.length > 0) {
      fallbacks.push(`${quartet.talker.id} ${quartet.text}`);
      // Record which clips are bare-character fallbacks. Their contour was not
      // separable inside the list, so the clip "may be flat" — a tone drill that
      // teaches a flat contour is worse than one that declines the clip.
      for (const tone of rendered.fallback) {
        fallbackKeys.add(`${quartet.talker.id}|${tone}|${quartet.text}`);
      }
      failures.push(...(await renderBare(provider, quartet)));
    }
    if (rendered.shapes.length > 0) {
      takes.set(`${quartet.plain}|${quartet.talker.id}`, {
        carrier: rendered.carrier,
        matched: rendered.matched,
        shapes: rendered.shapes.map((entry) => entry.shape).join(","),
      });
      if (rendered.carrier !== "plain") {
        pickedVariants.push(`${quartet.plain}/${quartet.talker.id} ${rendered.carrier}`);
      }
    } else {
      unmeasured.push(`${quartet.plain}/${quartet.talker.id}`);
    }
    done += 1;
    if (done % 10 === 0 || done === needed.length) {
      console.log(`  ${done}/${needed.length} quartets rendered`);
    }
  });

  // Whole words: synthesised, trimmed to their voiced core, then written. A
  // word that will not render is reported and left absent, which makes the
  // drill synthesise rather than play a wrong clip.
  let wordsDone = 0;
  await runPool(neededWords, options.concurrency, async (job) => {
    try {
      const audio = await synthesizeWithRetry(provider, job.text, job.voice);
      writeTrimmedWord(job, audio);
      written += 1;
    } catch (error) {
      failures.push(
        `${job.talker} ${job.text}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    wordsDone += 1;
    if (wordsDone % 50 === 0 || wordsDone === neededWords.length) {
      console.log(`  ${wordsDone}/${neededWords.length} words rendered`);
    }
  });

  // Bytes for every clip now on disk, including ones kept from an earlier run.
  let totalBytes = 0;
  for (const syllable of [...manifest.syllables, ...(manifest.partial ?? [])]) {
    for (const word of syllable.words) {
      for (const [talker, clip] of Object.entries(word.audio)) {
        // The flag lives on the utterance plan; copy it onto the manifest entry
        // so the drill can avoid the clip without re-deriving anything.
        const bare = [...fallbackKeys].some((key) => {
          const [id, tone, text] = key.split("|");
          return id === talker && Number(tone) === word.tone && text.includes(word.hanzi);
        });
        if (bare) clip.fallback = true;
        try {
          clip.bytes = fs.statSync(path.join(ROOT, "public", clip.file)).size;
          totalBytes += clip.bytes;
        } catch {
          clip.bytes = 0;
        }
      }
    }
  }

  for (const word of manifest.words ?? []) {
    for (const clip of Object.values(word.audio)) {
      try {
        clip.bytes = fs.statSync(path.join(ROOT, "public", clip.file)).size;
        totalBytes += clip.bytes;
      } catch {
        clip.bytes = 0;
      }
    }
  }

  for (const syllable of [...manifest.syllables, ...(manifest.partial ?? [])]) {
    const recorded: Record<string, ToneVoiceTake> = {};
    for (const talker of TONE_TALKERS) {
      const take = takes.get(`${syllable.plain}|${talker.id}`);
      if (take) recorded[talker.id] = take;
    }
    if (Object.keys(recorded).length > 0) syllable.takes = recorded;
  }

  fs.mkdirSync(path.dirname(MANIFEST_PATH), { recursive: true });
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  writeFallbackLog(fallbackKeys);
  writeTakeLog(takes);

  const chosen = [...manifest.syllables, ...(manifest.partial ?? [])].flatMap((syllable) =>
    Object.values(syllable.takes ?? {}),
  );
  const matching = chosen.filter((take) => take.matched >= 3).length;
  console.log("\nMeasured takes");
  console.log(`  takes recorded:  ${chosen.length}`);
  console.log(`  three or more:   ${matching}/${chosen.length}`);
  console.log(`  lengthened T3:   ${pickedVariants.length}`);
  if (unmeasured.length > 0) {
    console.log(`  unmeasured:      ${unmeasured.length} (${unmeasured.slice(0, 4).join(", ")})`);
  }

  console.log("\nDone");
  console.log(`  clips written:   ${written}`);
  console.log(`  fallbacks:       ${fallbacks.length} (bare character; tone may be flat)`);
  for (const fallback of fallbacks.slice(0, 10)) console.log(`    ${fallback}`);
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
