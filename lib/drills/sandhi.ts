/**
 * Connected-speech tone transcription.
 *
 * Twelve eight-syllable phrases, each with recorded audio at natural rate and
 * four candidate tone sequences. The learner hears the phrase and picks the
 * sequence; the distractors each differ from the answer in exactly one syllable,
 * so picking the right one requires hearing all eight, and a near miss tells the
 * learner which syllable went wrong rather than only that they were wrong.
 *
 * Why the phrases have no sandhi — see `sandhi-grade.ts`. Short version: this
 * app cannot verify what the synthesizer does with third-tone sandhi or 一/不, and
 * asking a question whose answer nobody has checked is worse than not asking it.
 *
 * Server-side only: it reads the phrase file and the audio manifest from disk.
 */
import fs from "node:fs";
import path from "node:path";

import { mulberry32 } from "@/lib/drills/minimal-pairs";
import { SANDHI_ITEMS } from "./sandhi-grade";

export interface SandhiPhrase {
  id: string;
  hanzi: string;
  syllables: string[];
  tones: number[];
  gloss: string;
}

export interface SandhiAudioEntry {
  id: string;
  hanzi: string;
  file: string;
  bytes: number;
  voice: string;
  rate: number;
}

export interface SandhiItem extends SandhiPhrase {
  /** Public URL of the recording, e.g. `/audio/sandhi/cs-01.mp3`. */
  audio: string;
  voice: string;
  options: number[][];
  answerIndex: number;
}

let cache: { items: SandhiItem[]; missing: string[] } | null = null;

function readPhrases(): SandhiPhrase[] {
  try {
    const parsed = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "content", "listening", "sandhi.json"), "utf8"),
    ) as { phrases?: unknown };
    if (!Array.isArray(parsed.phrases)) return [];
    return (parsed.phrases as Array<Record<string, unknown>>)
      .filter(
        (phrase) =>
          typeof phrase.id === "string" &&
          typeof phrase.hanzi === "string" &&
          Array.isArray(phrase.syllables) &&
          Array.isArray(phrase.tones),
      )
      .map((phrase) => ({
        id: phrase.id as string,
        hanzi: phrase.hanzi as string,
        syllables: (phrase.syllables as unknown[]).map(String),
        tones: (phrase.tones as unknown[]).map((tone) => Number(tone) || 0),
        gloss: typeof phrase.gloss === "string" ? phrase.gloss : "",
      }));
  } catch {
    return [];
  }
}

function readManifest(): Map<string, SandhiAudioEntry> {
  const map = new Map<string, SandhiAudioEntry>();
  try {
    const parsed = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "content", "generated", "sandhi-audio.json"), "utf8"),
    ) as { entries?: unknown };
    if (!Array.isArray(parsed.entries)) return map;
    for (const raw of parsed.entries as Array<Record<string, unknown>>) {
      if (typeof raw.id !== "string" || typeof raw.file !== "string") continue;
      map.set(raw.id, {
        id: raw.id,
        hanzi: typeof raw.hanzi === "string" ? raw.hanzi : "",
        file: raw.file,
        bytes: typeof raw.bytes === "number" ? raw.bytes : 0,
        voice: typeof raw.voice === "string" ? raw.voice : "",
        rate: typeof raw.rate === "number" ? raw.rate : 1,
      });
    }
  } catch {
    return map;
  }
  return map;
}

/**
 * Three distractors that each differ from the answer in one syllable.
 *
 * A distractor that differed in five syllables would be eliminated by hearing
 * half the phrase; one that differed in none would be a duplicate. One is the
 * width that makes the question "did you hear all eight".
 */
function distractors(tones: readonly number[], seed: number): number[][] {
  const random = mulberry32(seed);
  const out: number[][] = [];
  const seen = new Set<string>([tones.join("")]);
  let attempt = 0;
  while (out.length < 3 && attempt < 200) {
    attempt += 1;
    const position = Math.floor(random() * tones.length);
    const original = tones[position] ?? 0;
    // Move to a different tone, cycling through 1-4 and keeping 0 (neutral) in
    // play only when the answer puts it there.
    const alternatives = [1, 2, 3, 4].filter((tone) => tone !== original);
    const next = alternatives[Math.floor(random() * alternatives.length)] ?? 2;
    const candidate = [...tones];
    candidate[position] = next;
    const key = candidate.join("");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(candidate);
  }
  // Pathological fallback: the bank is fixed and small, so this should never run.
  while (out.length < 3) {
    const candidate = [...tones];
    candidate[out.length] = ((tones[out.length] ?? 1) % 4) + 1;
    out.push(candidate);
  }
  return out;
}

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let index = out.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    const held = out[index]!;
    out[index] = out[swap]!;
    out[swap] = held;
  }
  return out;
}

/** The splice above must land the answer in the intended slot. */
function assertSlot(options: number[][], tones: readonly number[], slot: number, id: string): void {
  const found = options.findIndex((option) => option.join("") === tones.join(""));
  if (found !== slot) throw new Error(`${id}: answer landed at ${found}, expected ${slot}`);
}

function build(): { items: SandhiItem[]; missing: string[] } {
  if (cache) return cache;
  const audio = readManifest();
  const missing: string[] = [];
  const items: SandhiItem[] = [];

  // Answer positions are balanced by construction, not left to the shuffle: a
  // plain shuffle put seven of twelve answers in the first slot, and a learner
  // clicking the first option scored 58% without hearing anything. Three answers
  // per slot, assigned in a seeded permutation, keeps the position unlearnable
  // without making it informative.
  const phases = readPhrases();
  const slots = shuffle(
    Array.from({ length: phases.length }, (_, index) => index % 4),
    mulberry32(20261129),
  );

  phases.forEach((phrase, index) => {
    const entry = audio.get(phrase.id);
    if (!entry) {
      missing.push(phrase.id);
      return;
    }
    // An eight-syllable phrase is the milestone's own unit; a seven- or
    // nine-syllable one would quietly change the bar.
    if (phrase.tones.length !== 8 || phrase.syllables.length !== 8) {
      missing.push(`${phrase.id} (not eight syllables)`);
      return;
    }
    const random = mulberry32(977 + index * 31);
    const wrong = distractors(phrase.tones, 41 + index);
    const slot = slots[index] ?? index % 4;
    const options: number[][] = [...wrong];
    options.splice(slot, 0, [...phrase.tones]);
    assertSlot(options, phrase.tones, slot, phrase.id);
    items.push({
      ...phrase,
      audio: `/audio/${entry.file}`,
      voice: entry.voice,
      options,
      answerIndex: slot,
    });
  });

  cache = { items, missing };
  return cache;
}

/** The phrases that have audio and eight syllables, in file order. */
export function sandhiItems(): SandhiItem[] {
  return build().items;
}

/** Phrases dropped because their audio or syllable count is wrong. */
export function sandhiMissing(): string[] {
  return build().missing;
}

export function sandhiItem(id: string): SandhiItem | null {
  return sandhiItems().find((item) => item.id === id) ?? null;
}

/** True when the set is the size the evidence rule assumes. */
export function sandhiComplete(): boolean {
  return sandhiItems().length >= SANDHI_ITEMS;
}
