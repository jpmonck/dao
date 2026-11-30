/**
 * A bug/confusion report, captured locally.
 *
 * The person who fixes a problem is not sitting beside the learner. A screenshot
 * of a broken sentence says what it looked like but not which unit, which item,
 * which build, or what the learner actually answered. These fields are the
 * smallest set that makes a report reproducible without a follow-up question.
 *
 * Nothing here is uploaded. `lib/feedback/local.ts` stores the report in the
 * browser and `lib/feedback/report.ts` turns it into text the learner can paste
 * into a chat or download. See `lib/product/free-forever.test.ts`: this path is
 * deliberately account-free.
 */

import { isStorableId } from "@/lib/drills/local-log";

export type FeedbackSurface =
  | "unit"
  | "lesson"
  | "drill"
  | "reading"
  | "exam"
  | "speaking";

/**
 * The stable id a report belongs to.
 *
 * A report is one use of the feedback control, so the id is minted once and then
 * kept. It is a storable id because every local `dao.*` record in this app has
 * to survive the same storage rules; see `isStorableId`.
 */
export interface FeedbackReport {
  /** Shape version. Bump only for a breaking change, never for a new field. */
  schema: 1;
  id: string;
  /** ISO timestamp, captured at the moment the report was created. */
  at: string;
  /** Path plus query at the moment of capture, never the origin. */
  route: string;
  surface: FeedbackSurface;
  /** Human label such as "grammar · cloze" or "HSK 1 · Unit 3". */
  surfaceDetail: string;
  /** Stable ids. Missing values are `null`, never omitted, so the export has a fixed shape. */
  unitId: string | null;
  exerciseId: string | null;
  readingItemId: string | null;
  paperId: string | null;
  exchangeId: string | null;
  lessonId: string | null;
  /** The exact prompt the learner saw, as far as the surface can reconstruct it. */
  prompt: string;
  /** What the learner answered, or "" when the surface has no answer (e.g. reading). */
  answer: string;
  /** The expected answer/gloss when the surface has one. */
  expected: string | null;
  /** The learner's own words. Optional, because the context is often enough. */
  note: string;
  /** Commit SHA (or the build value the app exposes); never an env var name. */
  build: string;
  /** Inner width in CSS pixels, because layout bugs depend on it. */
  viewportWidth: number;
}

/** What a surface supplies; the report adds id, timestamp, build and viewport. */
export type FeedbackDraft = Omit<
  FeedbackReport,
  "schema" | "id" | "at" | "build" | "viewportWidth"
>;

export const FEEDBACK_SCHEMA = 1;

/**
 * Caps chosen so a whole report still fits in a URL fragment, including the
 * pathological case where prompt, answer and expected are all Chinese text
 * (three UTF-8 bytes per character). `lib/feedback/report.test.ts` asserts the
 * worst case stays under `MAX_FRAGMENT_LENGTH`; raising a cap here should fail
 * that test rather than quietly shipping a 40KB link.
 */
export const FEEDBACK_LIMITS = {
  route: 240,
  surfaceDetail: 60,
  id: 48,
  prompt: 240,
  answer: 200,
  expected: 200,
  note: 300,
  build: 80,
} as const;

const SURFACES: readonly FeedbackSurface[] = [
  "unit",
  "lesson",
  "drill",
  "reading",
  "exam",
  "speaking",
];

const SURFACE_CODE: Record<FeedbackSurface, string> = {
  unit: "unit",
  lesson: "lesson",
  drill: "drill",
  reading: "read",
  exam: "exam",
  speaking: "speak",
};

export function isFeedbackSurface(value: unknown): value is FeedbackSurface {
  return typeof value === "string" && (SURFACES as readonly string[]).includes(value);
}

/** Trim to a generous cap; an export is a bug report, not a session dump. */
export function cap(value: string, limit: number): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  return trimmed.length <= limit ? trimmed : `${trimmed.slice(0, Math.max(0, limit - 1))}…`;
}

function optionalId(value: unknown): string | null {
  return typeof value === "string" && isStorableId(value) ? value : null;
}

function text(value: unknown, limit: number): string {
  return typeof value === "string" ? cap(value, limit) : "";
}

function optionalText(value: unknown, limit: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = cap(value, limit);
  return trimmed.length > 0 ? trimmed : null;
}

function isoTimestamp(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return Number.isNaN(Date.parse(value)) ? null : value;
}

/**
 * Parse one stored report, dropping anything that cannot be reproduced.
 *
 * Tolerant in the `lib/hsk/local-progress.ts` style: a corrupt value is an empty
 * list, not a thrown exception. A report without a route or a surface is not
 * actionable, so it is dropped rather than half-shown.
 */
export function parseFeedbackReport(value: unknown): FeedbackReport | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;

  if (typeof record.id !== "string" || !isStorableId(record.id)) return null;
  const at = isoTimestamp(record.at);
  if (!at) return null;
  if (!isFeedbackSurface(record.surface)) return null;
  if (typeof record.route !== "string") return null;
  const route = cap(record.route, FEEDBACK_LIMITS.route);
  if (!route.startsWith("/")) return null;
  const prompt = text(record.prompt, FEEDBACK_LIMITS.prompt);
  const answer = text(record.answer, FEEDBACK_LIMITS.answer);
  const note = text(record.note, FEEDBACK_LIMITS.note);
  const surfaceDetail = text(record.surfaceDetail, FEEDBACK_LIMITS.surfaceDetail);
  const build = text(record.build, FEEDBACK_LIMITS.build) || "unknown";
  const viewportWidth =
    typeof record.viewportWidth === "number" &&
    Number.isInteger(record.viewportWidth) &&
    record.viewportWidth >= 0 &&
    record.viewportWidth <= 20_000
      ? record.viewportWidth
      : 0;

  return {
    schema: FEEDBACK_SCHEMA,
    id: record.id,
    at,
    route,
    surface: record.surface,
    surfaceDetail,
    unitId: optionalId(record.unitId),
    exerciseId: optionalId(record.exerciseId),
    readingItemId: optionalId(record.readingItemId),
    paperId: optionalId(record.paperId),
    exchangeId: optionalId(record.exchangeId),
    lessonId: optionalId(record.lessonId),
    prompt,
    answer,
    expected: optionalText(record.expected, FEEDBACK_LIMITS.expected),
    note,
    build,
    viewportWidth,
  };
}

/**
 * Mint a report id that survives the practice-log/storage whitelist.
 *
 * The timestamp makes the id sortable and a short random suffix prevents two
 * reports captured in the same millisecond from replacing each other.
 */
export function mintFeedbackId(surface: FeedbackSurface, atMs = Date.now()): string {
  const stamp = Math.max(0, Math.trunc(atMs)).toString(36);
  const random = Math.random().toString(36).slice(2, 6).padEnd(4, "0");
  const candidate = `${SURFACE_CODE[surface]}.${stamp}.${random}`;
  if (isStorableId(candidate)) return candidate;
  // The surface codes and base-36 digits cannot fail today; this is the guard
  // that keeps a future surface code from silently minting an unstorable id.
  return `fb.${stamp}.${random}`;
}

/** The build identifier this app exposes to the browser. */
export function buildId(): string {
  const raw = process.env.NEXT_PUBLIC_BUILD_ID;
  if (typeof raw === "string" && raw.trim().length > 0) {
    return cap(raw, FEEDBACK_LIMITS.build);
  }
  return "dev";
}
