/**
 * Completed mock attempts, stored in the browser.
 *
 * S7's persistence is optional; the promise is not. An anonymous learner keeps
 * real exam history locally, like every other `dao.*` store. The record is what
 * the readiness estimator reads and what the history panel shows, so it holds
 * enough per-item detail to review a mistake without re-fetching a paper.
 *
 * Idempotence is by `attemptId`, generated once when the sitting starts. A
 * result page can be reloaded, a POST can be retried, and the same attempt is
 * still one row. That is why the id is not derived from the finish time.
 */
import type { ExamGrade, ItemOutcome } from "./grade";
import { secondsUsed, type ExamSession } from "./session";
import type { ClientPaper, SectionKind } from "./types";

export const EXAM_ATTEMPTS_KEY = "dao.exam.attempts.v1";
export const ATTEMPTS_CHANGED_EVENT = "dao.exam.attempts.changed";
const MAX_ATTEMPTS = 200;

export interface AttemptSection {
  kind: SectionKind;
  label: string;
  correct: number;
  total: number;
  share: number;
  /** Seconds spent in this section, including time burned after a reload. */
  secondsUsed: number;
}

export interface AttemptItem {
  id: string;
  kind: "choice" | "dictation";
  section: SectionKind;
  correct: boolean;
  given: string | null;
  expected: string;
  correctIndex?: number;
  options?: string[];
  characterShare?: number;
  sourceText?: string;
  pinyin?: string;
  en?: string;
}

export interface AttemptScore {
  points: number;
  maxPoints: number;
  share: number;
  passShare: number;
  passed: boolean;
}

export interface ExamAttempt {
  id: string;
  paperId: string;
  band: number;
  label: string;
  startedAt: string;
  finishedAt: string;
  score: AttemptScore;
  sections: AttemptSection[];
  /** Total seconds spent across the paper. */
  seconds: number;
  items: AttemptItem[];
}

function storageOf(explicit?: Storage): Storage | null {
  if (explicit) return explicit;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function finite(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function whole(value: unknown, min: number, max: number): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max
    ? value
    : null;
}

function iso(value: unknown): string | null {
  return typeof value === "string" && !Number.isNaN(Date.parse(value)) ? value : null;
}

function isKind(value: unknown): value is SectionKind {
  return value === "listening" || value === "reading" || value === "writing";
}

function parseItem(value: unknown): AttemptItem | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (typeof record.id !== "string" || record.id.length === 0) return null;
  if (record.kind !== "choice" && record.kind !== "dictation") return null;
  if (!isKind(record.section)) return null;
  if (typeof record.correct !== "boolean") return null;
  if (record.given !== null && typeof record.given !== "string") return null;
  if (typeof record.expected !== "string") return null;

  const item: AttemptItem = {
    id: record.id,
    kind: record.kind,
    section: record.section,
    correct: record.correct,
    given: (record.given as string | null) ?? null,
    expected: record.expected,
  };
  const index = whole(record.correctIndex, 0, 1000);
  if (index !== null) item.correctIndex = index;
  if (Array.isArray(record.options) && record.options.every((entry) => typeof entry === "string")) {
    item.options = record.options as string[];
  }
  const characterShare = finite(record.characterShare);
  if (characterShare !== null) item.characterShare = characterShare;
  if (typeof record.sourceText === "string") item.sourceText = record.sourceText;
  if (typeof record.pinyin === "string") item.pinyin = record.pinyin;
  if (typeof record.en === "string") item.en = record.en;
  return item;
}

function parseSection(value: unknown): AttemptSection | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (!isKind(record.kind)) return null;
  if (typeof record.label !== "string") return null;
  const correct = whole(record.correct, 0, 1000);
  const total = whole(record.total, 0, 1000);
  const share = finite(record.share);
  const used = finite(record.secondsUsed);
  if (correct === null || total === null || share === null || used === null) return null;
  return { kind: record.kind, label: record.label, correct, total, share, secondsUsed: used };
}

function parseAttempt(value: unknown): ExamAttempt | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (typeof record.id !== "string" || record.id.length === 0) return null;
  if (typeof record.paperId !== "string" || !/^hsk[1-6]-mock-[abc]$/.test(record.paperId)) return null;
  const band = whole(record.band, 1, 6);
  if (band === null) return null;
  if (typeof record.label !== "string") return null;
  const startedAt = iso(record.startedAt);
  const finishedAt = iso(record.finishedAt);
  if (!startedAt || !finishedAt) return null;

  if (!record.score || typeof record.score !== "object") return null;
  const scoreRecord = record.score as Record<string, unknown>;
  const points = finite(scoreRecord.points);
  const maxPoints = finite(scoreRecord.maxPoints);
  const share = finite(scoreRecord.share);
  const passShare = finite(scoreRecord.passShare);
  if (points === null || maxPoints === null || share === null || passShare === null) return null;
  if (typeof scoreRecord.passed !== "boolean") return null;

  if (!Array.isArray(record.sections) || !Array.isArray(record.items)) return null;
  const sections = record.sections.map(parseSection).filter((entry): entry is AttemptSection => entry !== null);
  const items = record.items.map(parseItem).filter((entry): entry is AttemptItem => entry !== null);
  if (sections.length === 0 || items.length === 0) return null;

  return {
    id: record.id,
    paperId: record.paperId,
    band,
    label: record.label,
    startedAt,
    finishedAt,
    score: {
      points,
      maxPoints,
      share,
      passShare,
      passed: scoreRecord.passed,
    },
    sections,
    seconds: Math.max(0, Math.round(finite(record.seconds) ?? 0)),
    items,
  };
}

export function parseAttempts(raw: string | null): ExamAttempt[] {
  if (!raw) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(value)) return [];
  return value
    .map(parseAttempt)
    .filter((entry): entry is ExamAttempt => entry !== null)
    .slice(-MAX_ATTEMPTS);
}

export function readAttempts(storage?: Storage): ExamAttempt[] {
  const store = storageOf(storage);
  if (!store) return [];
  try {
    return parseAttempts(store.getItem(EXAM_ATTEMPTS_KEY));
  } catch {
    return [];
  }
}

export function writeAttempts(attempts: ReadonlyArray<ExamAttempt>, storage?: Storage): void {
  const store = storageOf(storage);
  if (!store) return;
  try {
    store.setItem(EXAM_ATTEMPTS_KEY, JSON.stringify(attempts.slice(-MAX_ATTEMPTS)));
  } catch {
    // Blocked storage must not break the result screen.
  }
}

/**
 * Append one completed attempt. The same `id` twice is one row, so a reloaded
 * result page cannot inflate the history or the readiness sample.
 */
export function recordAttempt(attempt: ExamAttempt, storage?: Storage): ExamAttempt[] {
  const store = storageOf(storage);
  const existing = readAttempts(storage);
  if (!store || existing.some((entry) => entry.id === attempt.id)) return existing;
  const clean = parseAttempt(attempt);
  if (!clean) return existing;
  const next = [...existing, clean].slice(-MAX_ATTEMPTS);
  writeAttempts(next, store);
  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new Event(ATTEMPTS_CHANGED_EVENT));
    } catch {
      // A blocked event must not undo a saved attempt.
    }
  }
  return next;
}

export function clearAttempts(storage?: Storage): void {
  const store = storageOf(storage);
  if (!store) return;
  try {
    store.removeItem(EXAM_ATTEMPTS_KEY);
  } catch {
    // Ignore.
  }
}

export function attemptById(attempts: ReadonlyArray<ExamAttempt>, id: string): ExamAttempt | null {
  return attempts.find((entry) => entry.id === id) ?? null;
}

export function attemptsForBand(
  attempts: ReadonlyArray<ExamAttempt>,
  band: number,
): ExamAttempt[] {
  return attempts
    .filter((entry) => entry.band === band)
    .slice()
    .sort((a, b) => Date.parse(a.finishedAt) - Date.parse(b.finishedAt) || a.id.localeCompare(b.id));
}

export function latestAttempt(
  attempts: ReadonlyArray<ExamAttempt>,
  band: number,
): ExamAttempt | null {
  const rows = attemptsForBand(attempts, band);
  return rows.length > 0 ? rows[rows.length - 1]! : null;
}

/** Last `limit` shares for a band, oldest first. */
export function bandTrend(
  attempts: ReadonlyArray<ExamAttempt>,
  band: number,
  limit = 8,
): Array<{ attemptId: string; at: string; finishedAt: string; share: number; passed: boolean }> {
  return attemptsForBand(attempts, band)
    .slice(-Math.max(1, limit))
    .map((entry) => ({
      attemptId: entry.id,
      at: entry.finishedAt,
      finishedAt: entry.finishedAt,
      share: entry.score.share,
      passed: entry.score.passed,
    }));
}

/**
 * Turn a server grade and the sitting's clock into the history row.
 *
 * `secondsUsed` comes from the session, not from `finishedAt - startedAt`: a
 * reload or a closed tab burns time that the wall clock would otherwise hide,
 * and the row should say where the minutes actually went.
 */
export function attemptFromGrade(input: {
  paper: ClientPaper;
  session: ExamSession;
  grade: ExamGrade;
  finishedAt: number;
}): ExamAttempt {
  const { paper, session, grade, finishedAt } = input;
  const used = secondsUsed(paper, session);
  const sections: AttemptSection[] = grade.sections.map((section) => ({
    kind: section.kind,
    label: section.label,
    correct: section.correct,
    total: section.total,
    share: section.share,
    secondsUsed: used[section.kind] ?? 0,
  }));
  const sectionOf = new Map<string, SectionKind>();
  for (const section of paper.sections) {
    for (const item of section.items) sectionOf.set(item.id, section.kind);
  }
  const items: AttemptItem[] = grade.items.map((item: ItemOutcome) => ({
    id: item.id,
    kind: item.kind,
    section: sectionOf.get(item.id) ?? "reading",
    correct: item.correct,
    given: item.given,
    expected: item.expected,
    ...(item.correctIndex !== undefined ? { correctIndex: item.correctIndex } : {}),
    ...(item.options ? { options: item.options } : {}),
    ...(item.characterShare !== undefined ? { characterShare: item.characterShare } : {}),
    ...(item.sourceText ? { sourceText: item.sourceText } : {}),
    ...(item.pinyin ? { pinyin: item.pinyin } : {}),
    ...(item.en ? { en: item.en } : {}),
  }));
  return {
    id: session.attemptId,
    paperId: paper.id,
    band: paper.band,
    label: paper.label,
    startedAt: session.startedAt,
    finishedAt: new Date(finishedAt).toISOString(),
    score: {
      points: grade.points,
      maxPoints: grade.maxPoints,
      share: grade.share,
      passShare: grade.passShare,
      passed: grade.passed,
    },
    sections,
    seconds: sections.reduce((sum, section) => sum + section.secondsUsed, 0),
    items,
  };
}
