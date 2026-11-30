/**
 * The graded reading library.
 *
 * The dialogues are written one per unit, so their level is a side effect of
 * the lesson spine: at Band 1 that is twenty texts, and a learner reading two a
 * day runs out in ten days. This file is the deliberate corpus — original short
 * pieces written *to* a band rather than to a unit, with genres a person
 * actually reads (notices, messages, letters, news, small essays).
 *
 * The item shape deliberately follows `content/reading/passages.json`: the same
 * `id`, `title`, `setting`, `hanzi`, `en`, `names` and `notes` fields, with the
 * band the piece was written for and a genre label added. What is different is
 * that these are short inputs for the ranked queue, not timed drills: they
 * carry no question set, so they live here rather than in `passages.json`,
 * where the drill's loader would (correctly) refuse them for being under 300
 * characters.
 *
 * Server-side only: it reads the file from disk. Types and measurement live in
 * `shared.ts` and `corpus.ts`, which the queue imports through the page.
 */
import fs from "node:fs";
import path from "node:path";

import { READING_BANDS } from "./shared";
import type { ProperNoun } from "./shared";

export interface LibraryItem {
  id: string;
  /** The band the item was authored for. Coverage is measured, never assumed. */
  band: number;
  genre: string;
  title: string;
  setting: string;
  /** Paragraphs, split on blank lines in the source file. */
  paragraphs: string[];
  en: string;
  names: ProperNoun[];
  notes: string | null;
}

const LIBRARY_PATH = path.join(process.cwd(), "content", "reading", "library.json");

let cache: LibraryItem[] | null = null;

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function parseNames(raw: unknown): ProperNoun[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((entry): entry is Record<string, unknown> => typeof entry === "object" && entry !== null)
    .map((entry) => ({
      hanzi: asString(entry.hanzi),
      pinyin: asString(entry.pinyin),
      en: asString(entry.en),
    }))
    .filter((name) => name.hanzi.length > 0);
}

function parseBand(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isInteger(value)) return null;
  return (READING_BANDS as readonly number[]).includes(value) ? value : null;
}

function build(): LibraryItem[] {
  let rows: unknown[] = [];
  try {
    const parsed = JSON.parse(fs.readFileSync(LIBRARY_PATH, "utf8")) as { items?: unknown };
    rows = Array.isArray(parsed.items) ? parsed.items : [];
  } catch {
    // A missing library must not take the reader down; it just has less in it.
    rows = [];
  }

  const items: LibraryItem[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (typeof row !== "object" || row === null) continue;
    const record = row as Record<string, unknown>;
    const id = asString(record.id).trim();
    const band = parseBand(record.band);
    const hanzi = asString(record.hanzi);
    if (!id || band === null || !hanzi.trim() || seen.has(id)) continue;
    seen.add(id);
    const paragraphs = hanzi
      .split(/\n{2,}/)
      .map((paragraph) => paragraph.trim())
      .filter(Boolean);
    if (paragraphs.length === 0) continue;
    items.push({
      id,
      band,
      genre: asString(record.genre, "text"),
      title: asString(record.title, id),
      setting: asString(record.setting),
      paragraphs,
      en: asString(record.en),
      names: parseNames(record.names),
      notes: typeof record.notes === "string" ? record.notes : null,
    });
  }
  return items;
}

export function libraryItems(): LibraryItem[] {
  if (!cache) cache = build();
  return cache;
}

export function libraryItem(id: string): LibraryItem | null {
  return libraryItems().find((item) => item.id === id) ?? null;
}

export function libraryCount(): number {
  return libraryItems().length;
}

/**
 * Counts per band, for the gates that care that the top of the climb is
 * stocked rather than only the bottom. A band with no graded items is not an
 * error in the queue (unit dialogues fill in), but it is a gap in the corpus,
 * so `library.test.ts` reads this to fail rather than to report.
 */
export function libraryBandCounts(): Map<number, number> {
  const counts = new Map<number, number>();
  for (const item of libraryItems()) {
    counts.set(item.band, (counts.get(item.band) ?? 0) + 1);
  }
  return counts;
}
