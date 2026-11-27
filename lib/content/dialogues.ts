import fs from "node:fs";
import path from "node:path";

/**
 * Authored mini-dialogues.
 *
 * These are written under a strict vocabulary constraint: every content word in
 * a dialogue is from that unit or earlier within the same or a lower band. That
 * makes them usable as comprehensible input rather than decoration.
 *
 * Only HSK 1 and 2 are authored so far. Units without a dialogue fall back to
 * official grammar example sentences in the lesson builder.
 */

export interface DialogueTurn {
  speaker: "A" | "B";
  hanzi: string;
  pinyin: string;
  en: string;
}

export interface Dialogue {
  unitId: string;
  title: string;
  setting: string;
  turns: DialogueTurn[];
  targetWords: string[];
  notes: string | null;
}

interface DialoguePack {
  band: number;
  dialogues: Dialogue[];
}

const DIR = path.join(process.cwd(), "content", "dialogues");

let cache: Map<string, Dialogue> | null = null;

function loadAll(): Map<string, Dialogue> {
  if (cache) return cache;
  const map = new Map<string, Dialogue>();
  if (!fs.existsSync(DIR)) {
    cache = map;
    return cache;
  }
  for (const file of fs.readdirSync(DIR)) {
    if (!file.endsWith(".json")) continue;
    try {
      const pack = JSON.parse(fs.readFileSync(path.join(DIR, file), "utf8")) as DialoguePack;
      for (const dialogue of pack.dialogues ?? []) {
        if (dialogue?.unitId) map.set(dialogue.unitId, dialogue);
      }
    } catch {
      // A malformed dialogue pack must not take the whole app down.
    }
  }
  cache = map;
  return map;
}

export function getDialogue(unitId: string): Dialogue | null {
  return loadAll().get(unitId) ?? null;
}

export function hasDialogue(unitId: string): boolean {
  return loadAll().has(unitId);
}

export function dialogueCount(): number {
  return loadAll().size;
}

/** Input shape the lesson builder consumes. */
export interface DialogueInput {
  unitId: string;
  title: string;
  turns: Array<{ speaker: "A" | "B"; hanzi: string; pinyin: string; en: string }>;
}
