/**
 * The chengyu bank: fifty idioms, each with a sentence that needs one.
 *
 * Server-side only. Each question is one sentence with its idiom removed and four
 * idioms offered, so the item tests whether the idiom is understood well enough to
 * be chosen — which is the closest a browser gets to "use it correctly".
 *
 * The distractor set decides whether the question is fair. All four options are
 * real idioms from the same bank, and the wrong three are fixed per item rather
 * than drawn at sitting time: an idiom about preparing in advance is up against
 * 有备无患 and 未雨绸缪, not against 乱七八糟. A distractor nobody would ever pick
 * makes the bar easier than it looks, and a distractor drawn at random makes it
 * vary between sittings.
 */
import fs from "node:fs";
import path from "node:path";

import { IDIOM_ITEMS } from "@/lib/culture/idioms-shared";

export interface Idiom {
  id: string;
  hanzi: string;
  pinyin: string;
  gloss: string;
  sentence: string;
  /** Where the image comes from, shown once the learner has answered. */
  story: string;
}

export interface IdiomQuestion {
  /** `cy-07.1` — the practice-log exercise id. */
  id: string;
  /** The sentence with the idiom replaced by ＿＿＿＿. */
  prompt: string;
  options: string[];
  answerIndex: number;
  idiom: Idiom;
}

let cache: { questions: IdiomQuestion[]; bank: Idiom[]; missing: string[] } | null = null;

function readBank(): Idiom[] {
  try {
    const parsed = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "content", "culture", "idioms.json"), "utf8"),
    ) as { idioms?: unknown };
    if (!Array.isArray(parsed.idioms)) return [];
    return (parsed.idioms as Array<Record<string, unknown>>)
      .filter(
        (row) =>
          typeof row.id === "string" &&
          typeof row.hanzi === "string" &&
          typeof row.gloss === "string" &&
          typeof row.sentence === "string" &&
          typeof row.story === "string" &&
          (row.story as string).trim().length > 0 &&
          (row.sentence as string).includes(row.hanzi as string),
      )
      .map((row) => ({
        id: row.id as string,
        hanzi: row.hanzi as string,
        pinyin: typeof row.pinyin === "string" ? row.pinyin : "",
        gloss: row.gloss as string,
        sentence: row.sentence as string,
        story: (row.story as string).trim(),
      }));
  } catch {
    return [];
  }
}

/**
 * Meaning neighbourhoods. A question is only fair if the three wrong options are
 * idioms a learner might actually reach for, so distractors come from the same
 * neighbourhood as the answer: 有备无患 against 未雨绸缪 and 亡羊补牢, not against
 * 乱七八糟. Every idiom in the bank belongs to exactly one group.
 */
const GROUPS: string[][] = [
  // Effort and practice.
  ["cy-06", "cy-15", "cy-17", "cy-18", "cy-19", "cy-24", "cy-25", "cy-26", "cy-30", "cy-31"],
  // Preparation and risk.
  ["cy-03", "cy-04", "cy-05", "cy-14", "cy-22", "cy-23"],
  // What a thing is worth to someone.
  ["cy-01", "cy-10", "cy-11", "cy-12", "cy-13", "cy-16"],
  // Judging a claim or a person.
  ["cy-02", "cy-07", "cy-08", "cy-20", "cy-21", "cy-27", "cy-35"],
  // How to treat other people.
  ["cy-09", "cy-28", "cy-29", "cy-49"],
  // States of mind.
  ["cy-32", "cy-33", "cy-37", "cy-41", "cy-43", "cy-44", "cy-45", "cy-46", "cy-47", "cy-48"],
  // Clarity, noise, and crowds.
  ["cy-34", "cy-36", "cy-38", "cy-39", "cy-40", "cy-42", "cy-50"],
];

function groupOf(id: string): string[] {
  const group = GROUPS.find((members) => members.includes(id));
  return group ?? [];
}

/** Deterministic: the same bank yields the same options on every build. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x9e3779b9) >>> 0;
    let t = state;
    t ^= t >>> 16;
    t = Math.imul(t, 0x21f0aaad) >>> 0;
    t ^= t >>> 15;
    t = Math.imul(t, 0x735a2d97) >>> 0;
    t ^= t >>> 15;
    return (t >>> 0) / 4294967296;
  };
}

function build(): { questions: IdiomQuestion[]; bank: Idiom[]; missing: string[] } {
  if (cache) return cache;
  const bank = readBank();
  const missing: string[] = [];
  if (bank.length < IDIOM_ITEMS) {
    missing.push(`${bank.length} idioms in the bank, ${IDIOM_ITEMS} needed`);
    cache = { questions: [], bank, missing };
    return cache;
  }

  const questions: IdiomQuestion[] = bank.map((idiom, index) => {
    const random = seeded(index * 2_654_435_761 + 7);
    const byId = new Map(bank.map((entry) => [entry.id, entry]));
    const neighbours = groupOf(idiom.id)
      .map((id) => byId.get(id))
      .filter((entry): entry is Idiom => Boolean(entry) && entry!.id !== idiom.id)
      .map((entry) => entry.hanzi);
    const candidates = neighbours.length >= 3 ? neighbours : bank.map((entry) => entry.hanzi);
    const unique: string[] = [];
    // Rotate into the group so each item's three wrong options differ from its
    // neighbours' rather than always being the first three.
    for (let step = 0; step < candidates.length && unique.length < 3; step += 1) {
      const candidate = candidates[(index + step) % candidates.length]!;
      if (candidate !== idiom.hanzi && !unique.includes(candidate)) unique.push(candidate);
    }
    while (unique.length < 3) {
      const candidate = bank[Math.floor(random() * bank.length)]!;
      if (candidate.id !== idiom.id && !unique.includes(candidate.hanzi)) unique.push(candidate.hanzi);
    }

    const options = [idiom.hanzi, ...unique.slice(0, 3)];
    for (let i = options.length - 1; i > 0; i -= 1) {
      const swap = Math.floor(random() * (i + 1));
      const held = options[i]!;
      options[i] = options[swap]!;
      options[swap] = held;
    }

    return {
      id: `${idiom.id}.1`,
      prompt: idiom.sentence.replace(idiom.hanzi, "＿＿＿＿"),
      options,
      answerIndex: options.indexOf(idiom.hanzi),
      idiom,
    };
  });

  cache = { questions, bank, missing };
  return cache;
}

export function idiomQuestions(): IdiomQuestion[] {
  return build().questions;
}

export function idiomBank(): Idiom[] {
  return build().bank;
}

export function idiomsMissing(): string[] {
  return build().missing;
}
