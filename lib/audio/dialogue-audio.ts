/**
 * Dialogue audio reader and talker roster.
 *
 * `scripts/generate-dialogue-audio.ts` renders every turn of the authored
 * dialogue corpus with the voice of the turn's speaker and records the result
 * in `content/generated/dialogue-audio.json`. This module is the runtime side
 * of that contract:
 *
 *   - `DIALOGUE_TALKERS` is the canonical roster of Azure zh-CN neural voices
 *     the generator assigns from, one talker per voice.
 *   - `loadDialogueAudioManifest()` parses the generated manifest and never
 *     throws: a checkout without generated audio is a valid state.
 *   - `resolveDialogueTurnAudio(unitId, turnIndex)` maps one turn to its file.
 *
 * No network access and no TTS credentials: safe to import from a server
 * component (or a route handler) that only needs file URLs. The manifest read
 * is lazy and memoised, mirroring `lib/audio/manifest.ts`.
 */

import fs from "node:fs";
import path from "node:path";

export type DialogueSpeaker = "A" | "B";

export interface DialogueTalker {
  /** Stable short id, e.g. `"xiaoxiao"`. Not the Azure name. */
  id: string;
  /** Azure voice name, e.g. `"zh-CN-XiaoxiaoNeural"`. */
  voice: string;
  gender: "female" | "male";
  /** Display name for a UI, e.g. `"Xiaoxiao"`. */
  label: string;
}

export interface DialogueAudioEntry {
  lang: "zh";
  text: string;
  /** Public path, e.g. `/audio/dialogue/<sha1>.mp3`. */
  file: string;
  bytes: number;
  /** Azure voice name used for this line. */
  voice: string;
  /** Stable talker id (see `DIALOGUE_TALKERS`). */
  talker: string;
  speaker: DialogueSpeaker;
}

export interface DialogueAudioManifest {
  generatedAt: string;
  provider: string;
  talkers: Record<string, { gender: string; label: string }>;
  entries: Record<string, DialogueAudioEntry>;
}

function talker(
  voice: string,
  gender: DialogueTalker["gender"],
  label: string,
): DialogueTalker {
  const id = voice
    .replace(/^zh-CN-/, "")
    .replace(/Neural$/, "")
    .toLowerCase();
  return { id, voice, gender, label };
}

/**
 * Twelve stable zh-CN neural voices: six female, six male. The generator picks
 * a distinct pair per dialogue from a seeded hash of the unit id, so the
 * corpus exposes many talkers rather than one narrator.
 */
export const DIALOGUE_TALKERS: readonly DialogueTalker[] = [
  talker("zh-CN-XiaoxiaoNeural", "female", "Xiaoxiao"),
  talker("zh-CN-XiaoyiNeural", "female", "Xiaoyi"),
  talker("zh-CN-XiaochenNeural", "female", "Xiaochen"),
  talker("zh-CN-XiaohanNeural", "female", "Xiaohan"),
  talker("zh-CN-XiaoqiuNeural", "female", "Xiaoqiu"),
  talker("zh-CN-XiaozhenNeural", "female", "Xiaozhen"),
  talker("zh-CN-YunxiNeural", "male", "Yunxi"),
  talker("zh-CN-YunyangNeural", "male", "Yunyang"),
  talker("zh-CN-YunjianNeural", "male", "Yunjian"),
  talker("zh-CN-YunyeNeural", "male", "Yunye"),
  talker("zh-CN-YunfengNeural", "male", "Yunfeng"),
  talker("zh-CN-YunzeNeural", "male", "Yunze"),
];

const TALKER_BY_VOICE = new Map(DIALOGUE_TALKERS.map((item) => [item.voice, item]));
const TALKER_BY_ID = new Map(DIALOGUE_TALKERS.map((item) => [item.id, item]));

const GENERATED = path.join(process.cwd(), "content", "generated");
const MANIFEST_FILE = "dialogue-audio.json";

const EMPTY: DialogueAudioManifest = {
  generatedAt: "",
  provider: "none",
  talkers: {},
  entries: {},
};

const ENTRY_FILE = /^\/audio\/dialogue\/[a-f0-9]{40}\.mp3$/;

/** `hsk1-u001` + `3` -> `hsk1-u001#3`. */
export function dialogueTurnKey(unitId: string, turnIndex: number): string {
  return `${unitId}#${turnIndex}`;
}

/** Split a manifest key back into its unit id and turn index. */
export function parseDialogueTurnKey(
  key: string,
): { unitId: string; turnIndex: number } | null {
  const at = key.lastIndexOf("#");
  if (at <= 0) return null;
  const turnIndex = Number(key.slice(at + 1));
  if (!Number.isInteger(turnIndex) || turnIndex < 0) return null;
  return { unitId: key.slice(0, at), turnIndex };
}

function parseEntry(raw: unknown): DialogueAudioEntry | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const { text, file, bytes, voice, talker: talkerId, speaker } = record;
  if (typeof text !== "string" || text.length === 0) return null;
  if (typeof file !== "string" || !ENTRY_FILE.test(file)) return null;
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes < 0) return null;
  if (typeof voice !== "string" || voice.length === 0) return null;
  if (typeof talkerId !== "string" || talkerId.length === 0) return null;
  if (speaker !== "A" && speaker !== "B") return null;
  return { lang: "zh", text, file, bytes, voice, talker: talkerId, speaker };
}

function parseTalkers(raw: unknown): DialogueAudioManifest["talkers"] {
  const out: DialogueAudioManifest["talkers"] = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [voice, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== "object") continue;
    const record = value as Record<string, unknown>;
    const gender = typeof record.gender === "string" ? record.gender : "unknown";
    const label = typeof record.label === "string" ? record.label : voice;
    out[voice] = { gender, label };
  }
  return out;
}

/** Parse manifest JSON. Exported for tests and alternate storage. Never throws. */
export function parseDialogueAudioManifest(text: string | null): DialogueAudioManifest {
  if (!text) return EMPTY;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return EMPTY;
  }
  if (!raw || typeof raw !== "object") return EMPTY;
  const record = raw as Record<string, unknown>;

  const entries: Record<string, DialogueAudioEntry> = {};
  if (record.entries && typeof record.entries === "object") {
    for (const [key, value] of Object.entries(
      record.entries as Record<string, unknown>,
    )) {
      const entry = parseEntry(value);
      if (entry && parseDialogueTurnKey(key)) entries[key] = entry;
    }
  }

  return {
    generatedAt: typeof record.generatedAt === "string" ? record.generatedAt : "",
    provider: typeof record.provider === "string" ? record.provider : "unknown",
    talkers: parseTalkers(record.talkers),
    entries,
  };
}

let cache: DialogueAudioManifest | null = null;
/** unit + text -> clip, built lazily by `dialogueAudioForText`. */
let textCache: Map<string, string> | null = null;

/** The manifest for this process, memoised. Missing/corrupt -> empty. */
export function loadDialogueAudioManifest(): DialogueAudioManifest {
  if (cache) return cache;
  try {
    cache = parseDialogueAudioManifest(
      fs.readFileSync(path.join(GENERATED, MANIFEST_FILE), "utf8"),
    );
  } catch {
    cache = EMPTY;
  }
  return cache;
}

/** Clear the memoised manifest. Tests use this after writing a fixture. */
export function resetDialogueAudioManifestCache(): void {
  cache = null;
  textCache = null;
}

/**
 * Talkers that actually appear in the manifest, in roster order. Voices from a
 * manifest the roster does not know are appended so nothing disappears.
 */
export function dialogueManifestTalkers(
  manifest: DialogueAudioManifest = loadDialogueAudioManifest(),
): DialogueTalker[] {
  const seen = new Set<string>();
  for (const entry of Object.values(manifest.entries)) seen.add(entry.voice);

  const out: DialogueTalker[] = [];
  for (const item of DIALOGUE_TALKERS) {
    if (seen.has(item.voice)) out.push(item);
  }
  for (const voice of seen) {
    if (TALKER_BY_VOICE.has(voice)) continue;
    const meta = manifest.talkers[voice];
    out.push({
      id: voice
        .replace(/^zh-CN-/, "")
        .replace(/Neural$/, "")
        .toLowerCase(),
      voice,
      gender: meta?.gender === "male" ? "male" : "female",
      label: meta?.label ?? voice,
    });
  }
  return out;
}

/** The talker for a voice, when the roster knows it. */
export function dialogueTalkerForVoice(voice: string): DialogueTalker | null {
  return TALKER_BY_VOICE.get(voice) ?? null;
}

/** The talker for a stable id, when the roster knows it. */
export function dialogueTalkerForId(id: string): DialogueTalker | null {
  return TALKER_BY_ID.get(id) ?? null;
}

/**
 * Recorded clip for a turn, keyed by the unit and the exact text spoken.
 *
 * Dictation and the mock papers know the line, not the turn index, and two
 * turns in different units can share a line. The key therefore includes the
 * unit. The manifest is re-keyed once rather than scanned per item.
 *
 * Returns null when no clip was generated. It never falls back to a
 * synthesized voice: a missing clip is a missing clip, and the caller says so.
 */
export function dialogueAudioForText(unitId: string, text: string): string | null {
  if (!textCache) {
    textCache = new Map<string, string>();
    for (const [key, entry] of Object.entries(loadDialogueAudioManifest().entries)) {
      const parsed = parseDialogueTurnKey(key);
      if (!parsed) continue;
      const mapKey = `${parsed.unitId}\u0000${entry.text}`;
      if (!textCache.has(mapKey)) textCache.set(mapKey, entry.file);
    }
  }
  return textCache.get(`${unitId}\u0000${text}`) ?? null;
}

/** The manifest entry for one turn, or null when it was not generated. */
export function dialogueEntryForTurn(
  unitId: string,
  turnIndex: number,
  manifest: DialogueAudioManifest = loadDialogueAudioManifest(),
): DialogueAudioEntry | null {
  return manifest.entries[dialogueTurnKey(unitId, turnIndex)] ?? null;
}

/**
 * Public URL for one turn's audio, or null when the corpus predates the
 * generator or this turn failed. The URL is same-origin; the caller composes a
 * storage origin if the files are hosted elsewhere.
 */
export function resolveDialogueTurnAudio(
  unitId: string,
  turnIndex: number,
  manifest: DialogueAudioManifest = loadDialogueAudioManifest(),
): string | null {
  return dialogueEntryForTurn(unitId, turnIndex, manifest)?.file ?? null;
}
