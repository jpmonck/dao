/**
 * Local storage for bug/confusion reports.
 *
 * Mirrors `lib/hsk/local-progress.ts`: a versioned `dao.*` key, a `JSON.parse`
 * inside `try/catch`, and a safe empty list on every failure path. A learner
 * who clears storage or has a half-written value loses reports, not the app.
 */

import {
  FEEDBACK_LIMITS,
  FEEDBACK_SCHEMA,
  buildId,
  cap,
  mintFeedbackId,
  parseFeedbackReport,
  type FeedbackDraft,
  type FeedbackReport,
} from "./types";

export const FEEDBACK_STORAGE_KEY = "dao.feedback.reports.v1";
export const MAX_FEEDBACK_REPORTS = 100;

type StorageLike = Pick<Storage, "getItem" | "setItem">;

function storageOf(storage?: StorageLike | null): StorageLike | null {
  if (storage) return storage;
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

function readRaw(storage?: StorageLike | null): string | null {
  try {
    return storageOf(storage)?.getItem(FEEDBACK_STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
}

/** Parse a stored value without throwing. Accepts an object as a one-report list. */
export function parseFeedbackReports(raw: string | null): FeedbackReport[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }

  const values = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object"
      ? [parsed]
      : [];

  const reports: FeedbackReport[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    const report = parseFeedbackReport(value);
    if (!report || seen.has(report.id)) continue;
    seen.add(report.id);
    reports.push(report);
  }
  return reports;
}

export function readFeedbackReports(storage?: StorageLike | null): FeedbackReport[] {
  return parseFeedbackReports(readRaw(storage));
}

function persist(reports: FeedbackReport[], storage?: StorageLike | null): void {
  try {
    storageOf(storage)?.setItem(FEEDBACK_STORAGE_KEY, JSON.stringify(reports));
  } catch {
    // Quota or a disabled storage API: the in-memory copy is still shown, so the
    // learner can copy the report even if this browser cannot keep it.
  }
}

/** Insert or replace by id, newest first, capped so a session cannot grow forever. */
export function saveFeedbackReport(
  report: FeedbackReport,
  storage?: StorageLike | null,
): FeedbackReport[] {
  const parsed = parseFeedbackReport(report);
  if (!parsed) return readFeedbackReports(storage);
  const next = [parsed, ...readFeedbackReports(storage).filter((item) => item.id !== parsed.id)]
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, MAX_FEEDBACK_REPORTS);
  persist(next, storage);
  return next;
}

export function deleteFeedbackReport(
  id: string,
  storage?: StorageLike | null,
): FeedbackReport[] {
  const next = readFeedbackReports(storage).filter((report) => report.id !== id);
  persist(next, storage);
  return next;
}

export function clearFeedbackReports(storage?: StorageLike | null): void {
  try {
    storageOf(storage)?.setItem(FEEDBACK_STORAGE_KEY, JSON.stringify([]));
  } catch {
    // Nothing to recover; the caller is clearing, not studying.
  }
}

/**
 * Create and persist one report. Surfaces call this at the moment the learner
 * chooses copy/download/link, so a report is never exported without also being
 * recoverable in this browser.
 */
export function captureFeedbackReport(
  draft: FeedbackDraft,
  options: {
    at?: Date;
    build?: string;
    viewportWidth?: number;
    storage?: StorageLike | null;
  } = {},
): FeedbackReport {
  const at = options.at ?? new Date();
  const report: FeedbackReport = {
    schema: FEEDBACK_SCHEMA,
    id: mintFeedbackId(draft.surface, at.getTime()),
    at: at.toISOString(),
    route: cap(draft.route, FEEDBACK_LIMITS.route),
    surface: draft.surface,
    surfaceDetail: cap(draft.surfaceDetail, FEEDBACK_LIMITS.surfaceDetail),
    unitId: draft.unitId,
    exerciseId: draft.exerciseId,
    readingItemId: draft.readingItemId,
    paperId: draft.paperId,
    exchangeId: draft.exchangeId,
    lessonId: draft.lessonId,
    prompt: cap(draft.prompt, FEEDBACK_LIMITS.prompt),
    answer: cap(draft.answer, FEEDBACK_LIMITS.answer),
    expected: draft.expected ? cap(draft.expected, FEEDBACK_LIMITS.expected) : null,
    note: cap(draft.note, FEEDBACK_LIMITS.note),
    build: cap(options.build ?? buildId(), FEEDBACK_LIMITS.build) || "unknown",
    viewportWidth:
      typeof options.viewportWidth === "number" ? Math.trunc(options.viewportWidth) : 0,
  };

  const parsed = parseFeedbackReport(report);
  if (!parsed) return report;
  saveFeedbackReport(parsed, options.storage);
  return parsed;
}
