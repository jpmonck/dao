/**
 * News reports for the reading.news measurement.
 *
 * Server-side only: reads the report file. The drill receives the report together
 * with its question keys, because grading happens in the browser and the evidence
 * is the practice log.
 *
 * The component decides when the text is visible — it hides it for the questions,
 * which is what makes the questions a reading check rather than a lookup — and
 * this module's only job is to refuse an item that cannot carry the full bar: too
 * short to be a report, or short of ten questions with four options each.
 */
import fs from "node:fs";
import path from "node:path";

import { REPORT_MIN_CHARS, REPORT_QUESTIONS } from "@/lib/reading/reports-shared";

export interface ReportQuestion {
  prompt: string;
  options: string[];
  answer: number;
  /** The clause of the report that settles it. Shown after answering. */
  because: string;
}

export interface Report {
  id: string;
  title: string;
  summary: string;
  hanzi: string;
  en: string;
  questions: ReportQuestion[];
}

export interface ReportItem extends Report {
  /** Hanzi in the report, punctuation excluded. */
  characters: number;
}

let cache: { items: ReportItem[]; missing: string[] } | null = null;

function countHanzi(text: string): number {
  let count = 0;
  for (const character of text) if (/[\u4e00-\u9fff]/.test(character)) count += 1;
  return count;
}

function readReports(): Report[] {
  try {
    const parsed = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "content", "reading", "reports.json"), "utf8"),
    ) as { reports?: unknown };
    if (!Array.isArray(parsed.reports)) return [];
    return (parsed.reports as Array<Record<string, unknown>>)
      .filter(
        (row) =>
          typeof row.id === "string" && typeof row.hanzi === "string" && Array.isArray(row.questions),
      )
      .map((row) => ({
        id: row.id as string,
        title: typeof row.title === "string" ? row.title : (row.id as string),
        summary: typeof row.summary === "string" ? row.summary : "",
        hanzi: row.hanzi as string,
        en: typeof row.en === "string" ? row.en : "",
        questions: (row.questions as Array<Record<string, unknown>>)
          .filter(
            (question) =>
              typeof question.prompt === "string" &&
              Array.isArray(question.options) &&
              typeof question.answer === "number",
          )
          .map((question) => ({
            prompt: question.prompt as string,
            options: (question.options as unknown[]).map(String),
            answer: question.answer as number,
            because: typeof question.because === "string" ? question.because : "",
          })),
      }));
  } catch {
    return [];
  }
}

function build(): { items: ReportItem[]; missing: string[] } {
  if (cache) return cache;
  const items: ReportItem[] = [];
  const missing: string[] = [];

  for (const report of readReports()) {
    const characters = countHanzi(report.hanzi);
    if (characters < REPORT_MIN_CHARS) {
      missing.push(`${report.id} (${characters} characters)`);
      continue;
    }
    if (report.questions.length !== REPORT_QUESTIONS) {
      missing.push(`${report.id} (${report.questions.length} questions)`);
      continue;
    }
    if (report.questions.some((question) => question.options.length !== 4)) {
      missing.push(`${report.id} (option count)`);
      continue;
    }
    items.push({ ...report, characters });
  }

  cache = { items, missing };
  return cache;
}

export function reportItems(): ReportItem[] {
  return build().items;
}

export function reportsMissing(): string[] {
  return build().missing;
}

export function reportItem(id: string): ReportItem | null {
  return reportItems().find((item) => item.id === id) ?? null;
}
