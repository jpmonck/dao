/**
 * Reading audio reader and per-item casting.
 *
 * `scripts/generate-reading-audio.ts` renders every sentence of the graded
 * reading library (`content/reading/library.json`) in one voice per item and
 * records the result in `content/generated/reading-audio.json`. This module is
 * the runtime side of that contract:
 *
 *   - `readingSentences(text)` is the single sentence splitter. The generator,
 *     the coverage gate, the reader view and the tests all use it, so a clip
 *     cannot be addressed one way by the gate and another way by the player.
 *   - `castReadingTalker(itemId)` picks one talker from the existing dialogue
 *     roster with a seeded hash, so an item always sounds the same and voices
 *     vary across the library. No new voice set is introduced.
 *   - `resolveReadingSentenceAudio(itemId, index)` maps one sentence to its file.
 *
 * A reading item is addressed per sentence: `rd-b3-01#2`. A learner reading
 * Band 3 prose wants to replay one sentence, not re-hear the whole text. The
 * library is now 200 items and about 1,900 sentences (~42,000 billed
 * characters), so per-sentence costs the same few cents as per-item while being
 * far more useful.
 *
 * No network access and no TTS credentials: safe to import from a server
 * component (or a route handler) that only needs file URLs. The manifest read
 * is lazy and memoised, mirroring `lib/audio/dialogue-audio.ts`.
 */

import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

import {
  DIALOGUE_TALKERS,
  type DialogueTalker,
} from "./dialogue-audio";

export interface ReadingAudioEntry {
  lang: "zh";
  text: string;
  /** Public path, e.g. `/audio/reading/<sha1>.mp3`. */
  file: string;
  bytes: number;
  /** Azure voice name used for this sentence. */
  voice: string;
  /** Stable talker id (see `DIALOGUE_TALKERS`). */
  talker: string;
}

export interface ReadingAudioManifest {
  generatedAt: string;
  provider: string;
  talkers: Record<string, { gender: string; label: string }>;
  entries: Record<string, ReadingAudioEntry>;
}

/**
 * Sentence terminators. `…` is included because a trailing ellipsis ends a
 * spoken sentence even when no full stop follows it.
 */
const TERMINAL = /[。！？!?…]/;

/** Characters that may legally follow a terminator and still belong to it. */
const CLOSER = /[”’」』】）》)\]"]/;

/**
 * Split Chinese prose into the sentences a learner would want to replay.
 *
 * Punctuation is kept on the sentence it ends. Quotation marks, brackets and
 * consecutive terminators stay with the sentence, so `“多少钱？”` is one clip
 * and `……` is not split in two. Commas, colons and semicolons never split:
 * they are part of the same spoken unit.
 */
export function readingSentences(text: string): string[] {
  const characters = [...text];
  const out: string[] = [];
  let start = 0;
  let index = 0;

  while (index < characters.length) {
    if (!TERMINAL.test(characters[index]!)) {
      index += 1;
      continue;
    }

    let end = index + 1;
    while (end < characters.length && TERMINAL.test(characters[end]!)) end += 1;
    while (end < characters.length && CLOSER.test(characters[end]!)) end += 1;

    const sentence = characters.slice(start, end).join("").trim();
    if (sentence.length > 0) out.push(sentence);
    start = end;
    index = end;
  }

  const tail = characters.slice(start).join("").trim();
  if (tail.length > 0) out.push(tail);
  return out;
}

/** `rd-b3-01` + `2` -> `rd-b3-01#2`. */
export function readingSentenceKey(itemId: string, sentenceIndex: number): string {
  return `${itemId}#${sentenceIndex}`;
}

/** Split a manifest key back into its item id and sentence index. */
export function parseReadingSentenceKey(
  key: string,
): { itemId: string; sentenceIndex: number } | null {
  const at = key.lastIndexOf("#");
  if (at <= 0) return null;
  const sentenceIndex = Number(key.slice(at + 1));
  if (!Number.isInteger(sentenceIndex) || sentenceIndex < 0) return null;
  const itemId = key.slice(0, at);
  if (itemId.length === 0 || itemId.includes("#")) return null;
  return { itemId, sentenceIndex };
}

/**
 * One talker per item, chosen deterministically from `itemId`.
 *
 * The digest is a separate domain from the dialogue cast, so an item id that
 * happens to look like a unit id still gets its own assignment. The roster is
 * the dialogue roster: a reading voice is never a voice the rest of the app
 * does not already have.
 */
export function castReadingTalker(itemId: string): DialogueTalker {
  const digest = createHash("sha1")
    .update(`reading-cast|${itemId}`, "utf8")
    .digest();
  return DIALOGUE_TALKERS[digest.readUInt32BE(0) % DIALOGUE_TALKERS.length]!;
}

const GENERATED = path.join(process.cwd(), "content", "generated");
const MANIFEST_FILE = "reading-audio.json";

const EMPTY: ReadingAudioManifest = {
  generatedAt: "",
  provider: "none",
  talkers: {},
  entries: {},
};

const ENTRY_FILE = /^\/audio\/reading\/[a-f0-9]{40}\.mp3$/;

function parseEntry(raw: unknown): ReadingAudioEntry | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const { text, file, bytes, voice, talker } = record;
  if (typeof text !== "string" || text.length === 0) return null;
  if (typeof file !== "string" || !ENTRY_FILE.test(file)) return null;
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes < 0) return null;
  if (typeof voice !== "string" || voice.length === 0) return null;
  if (typeof talker !== "string" || talker.length === 0) return null;
  return { lang: "zh", text, file, bytes, voice, talker };
}

function parseTalkers(raw: unknown): ReadingAudioManifest["talkers"] {
  const out: ReadingAudioManifest["talkers"] = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [voice, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== "object") continue;
    const record = value as Record<string, unknown>;
    out[voice] = {
      gender: typeof record.gender === "string" ? record.gender : "unknown",
      label: typeof record.label === "string" ? record.label : voice,
    };
  }
  return out;
}

/** Parse manifest JSON. Exported for tests and alternate storage. Never throws. */
export function parseReadingAudioManifest(text: string | null): ReadingAudioManifest {
  if (!text) return EMPTY;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return EMPTY;
  }
  if (!raw || typeof raw !== "object") return EMPTY;
  const record = raw as Record<string, unknown>;

  const entries: Record<string, ReadingAudioEntry> = {};
  if (record.entries && typeof record.entries === "object") {
    for (const [key, value] of Object.entries(record.entries as Record<string, unknown>)) {
      const entry = parseEntry(value);
      if (entry && parseReadingSentenceKey(key)) entries[key] = entry;
    }
  }

  return {
    generatedAt: typeof record.generatedAt === "string" ? record.generatedAt : "",
    provider: typeof record.provider === "string" ? record.provider : "unknown",
    talkers: parseTalkers(record.talkers),
    entries,
  };
}

let cache: ReadingAudioManifest | null = null;

/** The manifest for this process, memoised. Missing/corrupt -> empty. */
export function loadReadingAudioManifest(): ReadingAudioManifest {
  if (cache) return cache;
  try {
    cache = parseReadingAudioManifest(
      fs.readFileSync(path.join(GENERATED, MANIFEST_FILE), "utf8"),
    );
  } catch {
    cache = EMPTY;
  }
  return cache;
}

/** Clear the memoised manifest. Tests use this after writing a fixture. */
export function resetReadingAudioManifestCache(): void {
  cache = null;
}

/** The manifest entry for one sentence, or null when it was not generated. */
export function readingEntryForSentence(
  itemId: string,
  sentenceIndex: number,
  manifest: ReadingAudioManifest = loadReadingAudioManifest(),
): ReadingAudioEntry | null {
  return manifest.entries[readingSentenceKey(itemId, sentenceIndex)] ?? null;
}

/**
 * Public URL for one sentence, or null when the corpus predates the generator
 * or this sentence failed. Same-origin, mirroring the dialogue resolver.
 */
export function resolveReadingSentenceAudio(
  itemId: string,
  sentenceIndex: number,
  manifest: ReadingAudioManifest = loadReadingAudioManifest(),
): string | null {
  return readingEntryForSentence(itemId, sentenceIndex, manifest)?.file ?? null;
}

export interface ReadingAudioResolution {
  talker: string;
  label: string;
  voice: string;
  /** One entry per sentence, in reading order. `null` means not generated. */
  files: Array<string | null>;
  missing: number;
}

/**
 * Resolve an item's sentences against the manifest and name its talker.
 *
 * The caller supplies the sentence count from the same splitter the generator
 * used, so the returned array lines up with the text the reader shows.
 */
export function readingAudioForItem(
  itemId: string,
  sentenceCount: number,
  manifest: ReadingAudioManifest = loadReadingAudioManifest(),
): ReadingAudioResolution {
  const talker = castReadingTalker(itemId);
  const files: Array<string | null> = [];
  let missing = 0;
  for (let index = 0; index < sentenceCount; index += 1) {
    const file = resolveReadingSentenceAudio(itemId, index, manifest);
    files.push(file);
    if (!file) missing += 1;
  }
  return { talker: talker.id, label: talker.label, voice: talker.voice, files, missing };
}
