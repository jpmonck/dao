import fs from "node:fs";
import path from "node:path";

import { contentSignature } from "@/lib/content/content-signature";

/**
 * Authored mini-dialogues.
 *
 * These are written under a strict vocabulary constraint: every content word in
 * a dialogue is from that unit or earlier within the same or a lower band. That
 * makes them usable as comprehensible input rather than decoration.
 *
 * All 175 units have an authored dialogue. Units are still allowed to have
 * none, and the lesson builder falls back to official grammar examples when
 * that happens.
 */

export interface DialogueTurn {
  speaker: "A" | "B";
  hanzi: string;
  pinyin: string;
  en: string;
}

export interface DialogueProperNoun {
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
  /**
   * People and places the dialogue mentions. Declared instead of guessed: HSK
   * word lists deliberately leave proper nouns out, so without this a text
   * about 小高 would report 高 as an unknown word the learner must study.
   */
  names?: DialogueProperNoun[];
  notes: string | null;
}

export interface DialoguePack {
  band: number;
  dialogues: Dialogue[];
}

const DIR = path.join(process.cwd(), "content", "dialogues");

let cache: Map<string, Dialogue> | null = null;
let cacheStamp = 0;

function loadAll(): Map<string, Dialogue> {
  if (cache && contentSignature() === cacheStamp) return cache;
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
  cacheStamp = contentSignature();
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

let packCache: DialoguePack[] | null = null;

/**
 * Every dialogue with the band it was authored for, in file order. Used by
 * drills that need the whole corpus (listening builds distractors from other
 * units in the same band), not by the unit view.
 */
export function getDialoguePacks(): ReadonlyArray<DialoguePack> {
  if (packCache) return packCache;
  const packs: DialoguePack[] = [];
  if (fs.existsSync(DIR)) {
    for (const file of fs.readdirSync(DIR).sort()) {
      if (!file.endsWith(".json")) continue;
      try {
        const pack = JSON.parse(
          fs.readFileSync(path.join(DIR, file), "utf8"),
        ) as DialoguePack;
        if (Array.isArray(pack?.dialogues)) {
          packs.push({ band: Number(pack.band), dialogues: pack.dialogues });
        }
      } catch {
        // Same policy as loadAll: one broken pack never breaks the app.
      }
    }
  }
  packCache = packs;
  return packCache;
}

/** Input shape the lesson builder consumes. */
export interface DialogueInput {
  unitId: string;
  title: string;
  turns: Array<{ speaker: "A" | "B"; hanzi: string; pinyin: string; en: string }>;
}
