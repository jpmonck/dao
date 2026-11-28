/**
 * The golden set: labelled utterances, and the rules for adding to them.
 *
 * Two tiers, never pooled. `synthetic` items are generated from known text, so
 * their labels are certain and their contours canonical: agreement there proves
 * the scorer separates the four tones *at all*, and catches regressions when a
 * threshold or template moves. `human` items are the number that matters for
 * learners, and they cannot be manufactured — each one needs a speaker block
 * with explicit consent, because a voice recording is not a corpus until
 * somebody agreed to it being one.
 *
 * Validation is strict on purpose. A malformed item that silently drops out
 * would make the agreement number look better than it is, which is the one
 * failure mode an evaluation set must not have.
 */

export type GoldenTier = "synthetic" | "human";

export type LabelTone = 1 | 2 | 3 | 4;

export interface GoldenSpeaker {
  /** Pseudonymous; never a name or an email. */
  id: string;
  /** Must be true. The parser rejects anything else. */
  consent: true;
  kind: "native" | "teacher" | "learner";
  /** Optional BCP-47 tag, e.g. zh-CN, zh-TW, en-US. */
  locale?: string;
}

export interface GoldenItem {
  id: string;
  text: string;
  pinyin: string;
  /**
   * One tone per syllable, 1-4. Neutral tone is out of scope for now.
   *
   * Single tones test whether the scorer can name a shape; sequences test the
   * thing learners actually meet — a word, where the scored contour carries
   * several tone targets and where the pitch movement is large enough to
   * measure at all.
   */
  tones: LabelTone[];
  tier: GoldenTier;
  speaker?: GoldenSpeaker;
  /** Relative to content/eval, e.g. audio/ma1.wav. */
  audio: string;
}

export interface GoldenSet {
  version: 1;
  description: string;
  provenance: {
    kind: string;
    voice?: string;
    generator?: string;
    note: string;
  };
  items: GoldenItem[];
}

const TONES: readonly number[] = [1, 2, 3, 4];
const ID = /^[a-z0-9][a-z0-9-]{0,31}$/;
const AUDIO = /^audio\/[a-z0-9][a-z0-9-]*\.wav$/;

export class GoldenSetError extends Error {
  constructor(message: string) {
    super(`tone-golden.json: ${message}`);
    this.name = "GoldenSetError";
  }
}

function fail(message: string): never {
  throw new GoldenSetError(message);
}

function parseItem(value: unknown, index: number): GoldenItem {
  if (!value || typeof value !== "object") fail(`item ${index} is not an object`);
  const record = value as Record<string, unknown>;

  if (typeof record.id !== "string" || !ID.test(record.id)) {
    fail(`item ${index} has an id that is not a slug ([a-z0-9-], up to 32 chars)`);
  }
  if (typeof record.text !== "string" || record.text.trim().length === 0) {
    fail(`item ${String(record.id)} has no text`);
  }
  if (typeof record.pinyin !== "string" || record.pinyin.trim().length === 0) {
    fail(`item ${String(record.id)} has no pinyin`);
  }

  if (!Array.isArray(record.tones) || record.tones.length < 1 || record.tones.length > 4) {
    fail(`item ${String(record.id)} must have one to four tones`);
  }
  const tones = record.tones;
  if (!tones.every((tone) => typeof tone === "number" && TONES.includes(tone))) {
    fail(`item ${String(record.id)} has a tone outside 1-4`);
  }

  if (record.tier !== "synthetic" && record.tier !== "human") {
    fail(`item ${String(record.id)} has tier ${String(record.tier)}; expected synthetic or human`);
  }

  // The default path is derived from the id, so a plain manifest stays readable
  // and an item that needs a different recording can still say so.
  const audio = typeof record.audio === "string" ? record.audio : `audio/${String(record.id)}.wav`;
  if (!AUDIO.test(audio)) {
    fail(`item ${String(record.id)} audio must be a WAV under audio/`);
  }

  let speaker: GoldenSpeaker | undefined;
  if (record.tier === "human") {
    if (!record.speaker || typeof record.speaker !== "object") {
      fail(`human item ${String(record.id)} needs a speaker block, including consent`);
    }
    const raw = record.speaker as Record<string, unknown>;
    if (raw.consent !== true) {
      fail(`human item ${String(record.id)} has no recorded consent`);
    }
    if (typeof raw.id !== "string" || raw.id.length === 0 || raw.id.length > 40) {
      fail(`human item ${String(record.id)} needs a pseudonymous speaker id`);
    }
    if (raw.kind !== "native" && raw.kind !== "teacher" && raw.kind !== "learner") {
      fail(`human item ${String(record.id)} speaker kind must be native, teacher or learner`);
    }
    speaker = {
      id: raw.id,
      consent: true,
      kind: raw.kind,
      ...(typeof raw.locale === "string" ? { locale: raw.locale } : {}),
    };
  }

  return {
    id: record.id,
    text: record.text,
    pinyin: record.pinyin,
    tones: tones as LabelTone[],
    tier: record.tier,
    audio,
    ...(speaker ? { speaker } : {}),
  };
}

export function parseGoldenSet(value: unknown): GoldenSet {
  if (!value || typeof value !== "object") fail("the file is not an object");
  const record = value as Record<string, unknown>;
  if (record.version !== 1) fail(`unsupported version ${String(record.version)}`);
  if (typeof record.description !== "string" || record.description.length === 0) {
    fail("a description is required, so the set cannot be repurposed without saying so");
  }

  const provenance = record.provenance as Record<string, unknown> | undefined;
  if (!provenance || typeof provenance.kind !== "string" || typeof provenance.note !== "string") {
    fail("provenance needs a kind and a note");
  }

  if (!Array.isArray(record.items) || record.items.length === 0) fail("no items");

  const items: GoldenItem[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < record.items.length; index += 1) {
    const item = parseItem(record.items[index], index);
    if (seen.has(item.id)) fail(`duplicate id ${item.id}`);
    seen.add(item.id);
    items.push(item);
  }

  return {
    version: 1,
    description: record.description,
    provenance: {
      kind: provenance.kind,
      note: provenance.note,
      ...(typeof provenance.voice === "string" ? { voice: provenance.voice } : {}),
      ...(typeof provenance.generator === "string" ? { generator: provenance.generator } : {}),
    },
    items,
  };
}
