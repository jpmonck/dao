/**
 * Four-tone talker audio reader.
 *
 * `sound.tones-talkers` asks for 80%+ on *4-option* tone identification across
 * at least six unfamiliar talkers. The existing minimal-pair drill cannot
 * measure that: it renders one contrast at a time, so a learner is choosing
 * between two tones they already know are the two in play. The same line in one
 * voice is also a proxy, not the milestone.
 *
 * This module is the runtime side of `scripts/generate-tone-voices.ts`, which
 * renders a set of syllables in *all four* tones, each in six voices. Because
 * every syllable has all four tones present, the four options are equally
 * likely and the prior is uniform — that is what makes the task a real
 * four-way discrimination rather than a two-way one in disguise.
 *
 * Each clip is one syllable cut out of a single spoken quartet (`妈，麻，马，骂。`)
 * by `lib/audio/quartet-cut.ts`. Asking Azure for a bare character does not
 * work: measured on that quartet, several voices return four near-identical
 * falling contours, so the four options sound the same. Cutting the quartet
 * gives four clips from one take — same voice, same level, only the tone
 * differs — which is exactly the comparison the drill asks for.
 *
 * ## The half-third tone, and what the generator does about it
 *
 * A third tone in non-final list position is a *half*-third tone: it falls to
 * low and never rises. Measured across the corpus as first rendered, only 11% of
 * T3 clips dipped while 48% measured as a fall, which is what makes 马 and 骂
 * sound alike and 3→4 the drill's largest confusion.
 *
 * Lengthening the syllable with a modal particle (`马啊`) restores the dip, but
 * no single particle fixes every voice. So the generator renders the plain list
 * and the lengthened variants, measures each take with the same classifier the
 * report uses, and keeps the take that reads correctly on the most tones — only
 * ever comparing verdicts taken from the encoded bytes that get written.
 * What it chose is recorded here, per syllable and talker, in `takes`.
 *
 * As with `dialogue-audio.ts`, a missing manifest is a valid state: the reader
 * never throws, and the drill degrades to "not measured" rather than inventing
 * audio.
 */

// `node:fs` is resolved at call time rather than imported at the top of the
// module. The drill's client component needs `TONE_VOICE_OPTIONS` and
// `gradeToneVoiceTrial`, and a static `node:fs` import would drag the whole
// filesystem into the browser bundle and break the Turbopack build. Same
// treatment as `lib/drills/minimal-pairs.ts`.
type NodeFs = { readFileSync: (file: string, encoding: string) => string };
type NodePath = { join: (...parts: string[]) => string };

function nodeBuiltin<T>(id: string): T | null {
  if (typeof process === "undefined") return null;
  const getBuiltinModule = (
    process as typeof process & {
      getBuiltinModule?: (moduleId: string) => unknown;
    }
  ).getBuiltinModule;
  if (typeof getBuiltinModule !== "function") return null;
  try {
    return getBuiltinModule.call(process, id) as T;
  } catch {
    return null;
  }
}

export interface ToneVoiceClip {
  /** Same-origin public path, e.g. `/audio/tone-voices/<sha1>.mp3`. */
  file: string;
  bytes: number;
  /**
   * True when the list would not cut and the clip is the bare character, whose
   * contour "may be flat". The tone drills avoid these: a clip that does not
   * demonstrate the tone teaches the wrong thing, and declining it is honest.
   */
  fallback?: boolean;
}

export interface ToneVoiceWord {
  tone: 1 | 2 | 3 | 4;
  hanzi: string;
  pinyin: string;
  gloss: string;
  /** Talker id -> clip. Every syllable carries all four tones for every talker. */
  audio: Record<string, ToneVoiceClip>;
}

/**
 * What one talker's take measured, recorded at render time.
 *
 * A pairing of four clips is worth playing only if its contours sound like the
 * tones they are filed under, and that is a property of the take, not of the
 * syllable: one voice dips its third tone in a plain list and another needs a
 * lengthened syllable to do it. Storing the verdict lets the drill say what was
 * measured instead of asserting that every clip is good.
 */
export interface ToneVoiceTake {
  /**
   * The carrier that won: `plain`, `t3+呢`, or `mixed(...)` when no single take
   * read correctly on all four tones and the best-measuring clip was taken per
   * tone.
   */
  carrier: string;
  /** How many of the syllable's tones read as their own contour (0–4). */
  matched: number;
  /** Per-tone shape, in the syllable's tone order, e.g. `level,rise,fall,fall`. */
  shapes: string;
}

export interface ToneVoiceSyllable {  /** Tone-stripped pinyin, e.g. `"ma"`. Two syllables never share this. */
  plain: string;
  /** Lowest HSK band in which these characters are taught. */
  band: number;
  words: ToneVoiceWord[];
  /** Talker id -> what its take measured. Absent on manifests written before this. */
  takes?: Record<string, ToneVoiceTake>;
}

/**
 * A two-syllable word recorded as one utterance.
 *
 * No cutting is involved: the prompt *is* the whole recording, so there is no
 * boundary to misplace. The drill attaches this clip only when the prompt's
 * written word matches `hanzi` exactly, because options are shown as text and
 * the clip is the only claim about sound.
 */
export interface ToneVoiceWordEntry {
  hanzi: string;
  pinyin: string;
  /** Tone-stripped pinyin. */
  plain: string;
  /** Surface tones per syllable, sandhi already applied. */
  tones: number[];
  band: number;
  audio: Record<string, ToneVoiceClip>;
}

export interface ToneVoiceManifest {
  generatedAt: string;
  provider: string;
  talkers: Record<string, { gender: string; label: string }>;
  /**
   * Syllables recorded in all four tones. The four-option drill requires these
   * and only these, because a missing tone would make that option a free
   * elimination and break the uniform prior.
   */
  syllables: ToneVoiceSyllable[];
  /**
   * Syllables recorded in two or three tones.
   *
   * The minimal-pair drill only ever compares two tones, so it does not need
   * all four — and around two thirds of the corpus's syllables are missing one.
   * They are kept separate rather than merged so `syllables` keeps meaning
   * exactly what the four-option drill assumes. Never used by that drill.
   */
  partial?: ToneVoiceSyllable[];
  /**
   * Two-syllable words, one whole-utterance recording per voice. Used by the
   * pair drill's sequence mode; the four-option drill never reads these.
   */
  words?: ToneVoiceWordEntry[];
}

const MANIFEST_RELATIVE = ["content", "generated", "tone-voices.json"] as const;

const EMPTY: ToneVoiceManifest = {
  generatedAt: "",
  provider: "",
  talkers: {},
  syllables: [],
};

let cache: ToneVoiceManifest | null = null;

export function parseToneVoiceManifest(text: string | null): ToneVoiceManifest {
  if (!text) return EMPTY;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return EMPTY;
  }
  if (typeof raw !== "object" || raw === null) return EMPTY;
  const record = raw as Record<string, unknown>;

  const talkers: ToneVoiceManifest["talkers"] = {};
  const talkersRaw = record.talkers;
  if (typeof talkersRaw === "object" && talkersRaw !== null) {
    for (const [id, value] of Object.entries(talkersRaw as Record<string, unknown>)) {
      if (typeof value !== "object" || value === null) continue;
      const entry = value as Record<string, unknown>;
      if (typeof entry.gender !== "string" || typeof entry.label !== "string") continue;
      talkers[id] = { gender: entry.gender, label: entry.label };
    }
  }

  const syllables: ToneVoiceSyllable[] = [];
  const syllablesRaw = Array.isArray(record.syllables) ? record.syllables : [];
  for (const value of syllablesRaw) {
    const parsed = parseSyllable(value);
    if (!parsed) continue;
    // A syllable is only usable if some talker covers all four tones; the drill
    // relies on that to keep the four options equally likely.
    if (parsed.words.length !== 4) continue;
    syllables.push(parsed);
  }

  // Recorded in two or three tones. Only the minimal-pair drill reads these: it
  // compares two tones, so a missing third costs it nothing, while it would
  // cost the four-option drill its uniform prior.
  const partial: ToneVoiceSyllable[] = [];
  const partialRaw = Array.isArray(record.partial) ? record.partial : [];
  for (const value of partialRaw) {
    const parsed = parseSyllable(value);
    if (!parsed) continue;
    if (parsed.words.length < 2 || parsed.words.length >= 4) continue;
    partial.push(parsed);
  }

  // Whole-word recordings for the pair drill's two-syllable mode.
  const words: ToneVoiceWordEntry[] = [];
  const wordsRaw = Array.isArray(record.words) ? record.words : [];
  for (const value of wordsRaw) {
    if (typeof value !== "object" || value === null) continue;
    const entry = value as Record<string, unknown>;
    if (typeof entry.hanzi !== "string" || !entry.hanzi) continue;
    if (typeof entry.pinyin !== "string") continue;
    if (!Array.isArray(entry.tones)) continue;
    const tones = entry.tones.filter(
      (tone): tone is number => typeof tone === "number" && tone >= 1 && tone <= 4,
    );
    if (tones.length !== 2) continue;
    const audio: Record<string, ToneVoiceClip> = {};
    if (typeof entry.audio === "object" && entry.audio !== null) {
      for (const [talker, clip] of Object.entries(entry.audio as Record<string, unknown>)) {
        if (typeof clip !== "object" || clip === null) continue;
        const file = (clip as Record<string, unknown>).file;
        if (typeof file !== "string" || !file) continue;
        const bytes = (clip as Record<string, unknown>).bytes;
        const fallback = (clip as Record<string, unknown>).fallback === true;
        audio[talker] = {
          file,
          bytes: typeof bytes === "number" ? bytes : 0,
          ...(fallback ? { fallback: true } : {}),
        };
      }
    }
    if (Object.keys(audio).length === 0) continue;
    words.push({
      hanzi: entry.hanzi,
      pinyin: entry.pinyin,
      plain: typeof entry.plain === "string" ? entry.plain : "",
      tones,
      band: typeof entry.band === "number" ? Math.floor(entry.band) : 1,
      audio,
    });
  }

  return {
    generatedAt: typeof record.generatedAt === "string" ? record.generatedAt : "",
    provider: typeof record.provider === "string" ? record.provider : "",
    talkers,
    syllables,
    partial,
    words,
  };
}

/** One syllable entry, or null when its shape is unusable. Never throws. */
function parseSyllable(value: unknown): ToneVoiceSyllable | null {
  if (typeof value !== "object" || value === null) return null;
  const entry = value as Record<string, unknown>;
  if (typeof entry.plain !== "string" || entry.plain.length === 0) return null;
  const band = typeof entry.band === "number" ? Math.floor(entry.band) : 1;
  const wordsRaw = Array.isArray(entry.words) ? entry.words : [];
  const words: ToneVoiceWord[] = [];
  for (const word of wordsRaw) {
    if (typeof word !== "object" || word === null) continue;
    const item = word as Record<string, unknown>;
    const tone = item.tone;
    if (tone !== 1 && tone !== 2 && tone !== 3 && tone !== 4) continue;
    if (typeof item.hanzi !== "string" || typeof item.pinyin !== "string") continue;
    const audio: Record<string, ToneVoiceClip> = {};
    if (typeof item.audio === "object" && item.audio !== null) {
      for (const [talker, clip] of Object.entries(item.audio as Record<string, unknown>)) {
        if (typeof clip !== "object" || clip === null) continue;
        const file = (clip as Record<string, unknown>).file;
        const bytes = (clip as Record<string, unknown>).bytes;
        if (typeof file !== "string") continue;
        const fallback = (clip as Record<string, unknown>).fallback === true;
        audio[talker] = {
          file,
          bytes: typeof bytes === "number" ? bytes : 0,
          ...(fallback ? { fallback: true } : {}),
        };
      }
    }
    if (Object.keys(audio).length === 0) continue;
    words.push({
      tone,
      hanzi: item.hanzi,
      pinyin: item.pinyin,
      gloss: typeof item.gloss === "string" ? item.gloss : "",
      audio,
    });
  }
  if (words.length === 0) return null;

  // What each talker's take measured. Dropped here once, which made a manifest
  // that recorded the measurement read back as though it never happened.
  const takes: Record<string, ToneVoiceTake> = {};
  if (typeof entry.takes === "object" && entry.takes !== null) {
    for (const [talker, value] of Object.entries(entry.takes as Record<string, unknown>)) {
      if (typeof value !== "object" || value === null) continue;
      const take = value as Record<string, unknown>;
      if (typeof take.carrier !== "string" || typeof take.matched !== "number") continue;
      if (typeof take.shapes !== "string") continue;
      takes[talker] = { carrier: take.carrier, matched: take.matched, shapes: take.shapes };
    }
  }

  return {
    plain: entry.plain,
    band,
    words,
    ...(Object.keys(takes).length > 0 ? { takes } : {}),
  };
}

/** Parsed manifest, read at most once per process. Never throws. */
export function loadToneVoiceManifest(): ToneVoiceManifest {
  if (cache) return cache;
  let text: string | null = null;
  const fs = nodeBuiltin<NodeFs>("node:fs");
  const path = nodeBuiltin<NodePath>("node:path");
  if (fs && path) {
    try {
      text = fs.readFileSync(path.join(process.cwd(), ...MANIFEST_RELATIVE), "utf8");
    } catch {
      text = null;
    }
  }
  cache = parseToneVoiceManifest(text);
  return cache;
}

export function resetToneVoiceManifestCache(): void {
  cache = null;
}

/**
 * Talker ids that cover every syllable.
 *
 * A talker who is missing one tone would make that tone's option set
 * unbalanced, so the set is intersected rather than unioned.
 */
export function toneVoiceTalkers(
  manifest: ToneVoiceManifest = loadToneVoiceManifest(),
): string[] {
  if (manifest.syllables.length === 0) return [];
  return Object.keys(manifest.talkers)
    .filter((id) => manifest.syllables.every((syllable) =>
      syllable.words.every((word) => Boolean(word.audio[id])),
    ))
    .sort();
}

/**
 * The contour a talker's clip for `tone` was measured to have, or null when it
 * was never measured.
 *
 * Read from the take recorded at render time, not from the audio: the drill runs
 * in the browser and cannot run a pitch tracker before every prompt. A null
 * means "not measured", which is different from "measured wrong" — the caller
 * may still play it.
 */
export function toneTakeShape(
  syllable: ToneVoiceSyllable,
  talker: string,
  tone: 1 | 2 | 3 | 4,
): string | null {
  const take = syllable.takes?.[talker];
  if (!take) return null;
  const index = syllable.words.findIndex((word) => word.tone === tone);
  if (index < 0) return null;
  return take.shapes.split(",")[index] ?? null;
}

/** Clip for one syllable/tone/talker, or null when it was never rendered. */
export function toneVoiceClip(
  plain: string,
  tone: 1 | 2 | 3 | 4,
  talker: string,
  manifest: ToneVoiceManifest = loadToneVoiceManifest(),
): ToneVoiceClip | null {
  const syllable = manifest.syllables.find((entry) => entry.plain === plain);
  if (!syllable) return null;
  const word = syllable.words.find((entry) => entry.tone === tone);
  if (!word) return null;
  return word.audio[talker] ?? null;
}
