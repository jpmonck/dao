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
}

export interface ToneVoiceWord {
  tone: 1 | 2 | 3 | 4;
  hanzi: string;
  pinyin: string;
  gloss: string;
  /** Talker id -> clip. Every syllable carries all four tones for every talker. */
  audio: Record<string, ToneVoiceClip>;
}

export interface ToneVoiceSyllable {
  /** Tone-stripped pinyin, e.g. `"ma"`. Two syllables never share this. */
  plain: string;
  /** Lowest HSK band in which these characters are taught. */
  band: number;
  words: ToneVoiceWord[];
}

export interface ToneVoiceManifest {
  generatedAt: string;
  provider: string;
  talkers: Record<string, { gender: string; label: string }>;
  syllables: ToneVoiceSyllable[];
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
    if (typeof value !== "object" || value === null) continue;
    const entry = value as Record<string, unknown>;
    if (typeof entry.plain !== "string") continue;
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
        for (const [talker, clip] of Object.entries(
          item.audio as Record<string, unknown>,
        )) {
          if (typeof clip !== "object" || clip === null) continue;
          const file = (clip as Record<string, unknown>).file;
          const bytes = (clip as Record<string, unknown>).bytes;
          if (typeof file !== "string") continue;
          audio[talker] = { file, bytes: typeof bytes === "number" ? bytes : 0 };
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
    // A syllable is only usable if some talker covers all four tones; the drill
    // relies on that to keep the four options equally likely.
    const usable = words.length === 4;
    if (!usable) continue;
    syllables.push({ plain: entry.plain, band, words });
  }

  return {
    generatedAt: typeof record.generatedAt === "string" ? record.generatedAt : "",
    provider: typeof record.provider === "string" ? record.provider : "",
    talkers,
    syllables,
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
