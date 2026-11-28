/**
 * Modern essays quoting classical constructions, for the grammar.formal measurement.
 *
 * Server-side only: reads the essay file. The drill receives the essay with its
 * question keys, because grading happens in the browser and the evidence is the
 * practice log.
 *
 * The milestone's claim is recognition: "recognise 文言 patterns quoted inside
 * modern writing". That is checkable, unlike writing a classical sentence — so
 * each question takes one construction as it appears in the essay and asks what it
 * does there. The trap in most of them is the modern reading of a character
 * (未尝 as a plain negative, 但 as "but", 至于 as "up to"), which is exactly the
 * misreading the milestone is about.
 */
import fs from "node:fs";
import path from "node:path";

import { ESSAY_MIN_CHARS, ESSAY_QUESTIONS } from "@/lib/reading/essays-shared";

export interface EssayQuestion {
  id: string;
  prompt: string;
  /** The construction itself, e.g. 未尝不. */
  quote: string;
  options: string[];
  answer: number;
  /** The clause of the essay that contains it. */
  because: string;
  /** Why the wrong reading is tempting. */
  note?: string;
}

export interface Essay {
  id: string;
  title: string;
  summary: string;
  hanzi: string;
  en: string;
}

export interface EssayItem extends Essay {
  characters: number;
  questions: EssayQuestion[];
}

let cache: { items: EssayItem[]; missing: string[] } | null = null;

function countHanzi(text: string): number {
  let count = 0;
  for (const character of text) if (/[\u4e00-\u9fff]/.test(character)) count += 1;
  return count;
}

function build(): { items: EssayItem[]; missing: string[] } {
  if (cache) return cache;
  const items: EssayItem[] = [];
  const missing: string[] = [];

  let raw: { essays?: unknown; constructions?: unknown } = {};
  try {
    raw = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "content", "reading", "essays.json"), "utf8"),
    ) as { essays?: unknown; constructions?: unknown };
  } catch {
    raw = {};
  }

  const essays = Array.isArray(raw.essays) ? (raw.essays as Array<Record<string, unknown>>) : [];
  const constructions = Array.isArray(raw.constructions)
    ? (raw.constructions as Array<Record<string, unknown>>)
    : [];

  const questions: EssayQuestion[] = constructions
    .filter(
      (row) =>
        typeof row.id === "string" &&
        typeof row.prompt === "string" &&
        typeof row.quote === "string" &&
        Array.isArray(row.options) &&
        typeof row.answer === "number",
    )
    .map((row) => ({
      id: row.id as string,
      prompt: row.prompt as string,
      quote: row.quote as string,
      options: (row.options as unknown[]).map(String),
      answer: row.answer as number,
      because: typeof row.because === "string" ? row.because : "",
      ...(typeof row.note === "string" ? { note: row.note } : {}),
    }));

  for (const rawEssay of essays) {
    if (typeof rawEssay.id !== "string" || typeof rawEssay.hanzi !== "string") continue;
    const essay = rawEssay as { id: string; hanzi: string } & Record<string, unknown>;
    const id = essay.id;
    const characters = countHanzi(essay.hanzi);
    if (characters < ESSAY_MIN_CHARS) {
      missing.push(`${id} (${characters} characters)`);
      continue;
    }
    // Constructions are declared with ids that start with the essay id: an essay
    // that borrowed another's questions would ask about a phrase it does not have.
    const mine = questions.filter((question) => question.id.startsWith(`${id}-`));
    const unattached = mine.filter((question) => !essay.hanzi.includes(question.because));
    if (unattached.length > 0) {
      missing.push(`${id} (${unattached.length} quotes not in the text)`);
      continue;
    }
    if (mine.length !== ESSAY_QUESTIONS) {
      missing.push(`${id} (${mine.length} constructions)`);
      continue;
    }
    if (mine.some((question) => question.options.length !== 4)) {
      missing.push(`${id} (option count)`);
      continue;
    }
    items.push({
      id,
      title: typeof essay.title === "string" ? essay.title : id,
      summary: typeof essay.summary === "string" ? essay.summary : "",
      hanzi: essay.hanzi,
      en: typeof essay.en === "string" ? essay.en : "",
      characters,
      questions: mine,
    });
  }

  cache = { items, missing };
  return cache;
}

export function essayItems(): EssayItem[] {
  return build().items;
}

export function essaysMissing(): string[] {
  return build().missing;
}

export function essayItem(id: string): EssayItem | null {
  return essayItems().find((item) => item.id === id) ?? null;
}
