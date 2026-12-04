/**
 * The daily session: one screen with a beginning and an end.
 *
 * Until now the learner stitched four pages together themselves — `/plan`,
 * `/review`, `/lesson`, `/tutors` — and the habit lived in their head rather
 * than in the product. A session is that plan made *runnable*: an ordered list
 * of stages, a cursor, and enough stored state that closing the tab is not the
 * same as giving up.
 *
 * Everything in this module is pure. Storage lives in `store.ts`, so the whole
 * lifecycle — start, advance, finish, resume, streak — is testable without a
 * browser, which is also what makes the seven-day simulation possible.
 *
 * Design notes worth keeping:
 *
 * - **Dates are local calendar dates, not UTC.** A streak measured in UTC breaks
 *   for anyone east of Greenwich at 9am — including all of China, which is the
 *   audience. `localDate` is the only date formatter in this module.
 * - **Skipping is recorded as an outcome, not an absence.** A skipped required
 *   stage is evidence that today did not fit, and the end card says so rather
 *   than pretending the session was complete.
 * - **A session is finished, never "abandoned" mid-way.** If the learner leaves
 *   and comes back the next day, yesterday's session is closed by
 *   `closeStaleSession` and becomes history. Nothing is silently resurrected.
 */

export const SESSION_KEY = "dao.session.v1";
/** Enough history for a year of daily sessions; enough to bound the payload. */
export const SESSION_HISTORY_LIMIT = 400;

export type StageKind = "review" | "lesson" | "drill" | "tutor" | "immersion" | "break";

export type StageOutcome = "done" | "skipped";

/**
 * How the stage came to be recorded.
 *
 * `evidence` means the runner found the stage's own record — a graded card, a
 * completed unit, answered drill items. `self` means the learner said so. The
 * distinction is surfaced rather than merged: a session built entirely from
 * self-reports should not be presented as verified.
 */
export type StageSource = "self" | "evidence";

export interface SessionStage {
  id: string;
  kind: StageKind;
  title: string;
  /** Why this stage is here, in the learner's terms. Shown verbatim. */
  reason: string;
  minutes: number;
  /** Where the work happens. Every stage has one; see `composeSession`. */
  href: string;
  required: boolean;
}

export interface CompletedStage {
  id: string;
  at: string;
  outcome: StageOutcome;
  /** Minutes the runner measured, or the stage's estimate if it could not. */
  minutes: number;
  /** Absent in records written before this field existed; read as "self". */
  source?: StageSource;
}

export interface SessionRecord {
  /** Local calendar date this session belongs to, `YYYY-MM-DD`. */
  date: string;
  startedAt: string;
  finishedAt: string | null;
  stages: SessionStage[];
  completed: CompletedStage[];
  /** True when this was the two-minute fallback rather than a full session. */
  fallback: boolean;
  budgetMinutes: number;
}

export interface SessionProgress {
  done: number;
  total: number;
  minutesDone: number;
  minutesLeft: number;
  /** The stage the learner would start next, or null when finished. */
  current: SessionStage | null;
}

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

/**
 * The learner's local calendar date.
 *
 * `toISOString().slice(0, 10)` is the tempting one-liner and it is wrong: it
 * shifts by the UTC offset, so a session finished at 08:00 in Beijing lands on
 * the previous day and the streak silently resets every morning.
 */
export function localDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Parse a `YYYY-MM-DD` as a local date at midnight. */
function parseLocalDate(key: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Shift a calendar-date key by whole days, staying on local midnight. */
export function shiftDate(key: string, days: number): string {
  const parsed = parseLocalDate(key);
  if (!parsed) return key;
  parsed.setDate(parsed.getDate() + days);
  return localDate(parsed);
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

export interface StartOptions {
  stages: SessionStage[];
  budgetMinutes: number;
  fallback?: boolean;
  now?: Date;
}

export function startSession({ stages, budgetMinutes, fallback = false, now = new Date() }: StartOptions): SessionRecord {
  return {
    date: localDate(now),
    startedAt: now.toISOString(),
    finishedAt: null,
    stages,
    completed: [],
    fallback,
    budgetMinutes,
  };
}

export function isFinished(session: SessionRecord): boolean {
  return session.finishedAt !== null;
}

/** The next stage to do: the first one not already recorded. */
export function currentStage(session: SessionRecord): SessionStage | null {
  const seen = new Set(session.completed.map((entry) => entry.id));
  return session.stages.find((stage) => !seen.has(stage.id)) ?? null;
}

export function progressOf(session: SessionRecord): SessionProgress {
  const done = session.stages.filter((stage) => session.completed.some((entry) => entry.id === stage.id));
  const doneIds = new Set(done.map((stage) => stage.id));
  const minutesDone = session.stages
    .filter((stage) => doneIds.has(stage.id))
    .reduce((sum, stage) => sum + stage.minutes, 0);

  return {
    done: done.length,
    total: session.stages.length,
    minutesDone,
    minutesLeft: Math.max(0, session.budgetMinutes - minutesDone),
    current: currentStage(session),
  };
}

/**
 * Record the current stage and move on.
 *
 * Finishing the last stage closes the session. A session with no stages is
 * closed immediately rather than sitting at a cursor that points nowhere.
 */
export function advance(
  session: SessionRecord,
  outcome: StageOutcome,
  now: Date = new Date(),
  source: StageSource = "self",
): SessionRecord {
  if (session.finishedAt) return session;
  const stage = currentStage(session);
  if (!stage) return { ...session, finishedAt: now.toISOString() };

  const completed = [
    ...session.completed,
    { id: stage.id, at: now.toISOString(), outcome, minutes: stage.minutes, source },
  ];
  const next: SessionRecord = { ...session, completed };
  return remainingStages(next).length === 0 ? { ...next, finishedAt: now.toISOString() } : next;
}

/**
 * The moment the current stage became current, which is the window inference
 * looks at. Derived rather than stored: one less field to keep in sync.
 */
export function sinceOf(session: SessionRecord): Date {
  const last = session.completed.at(-1);
  const iso = last?.at ?? session.startedAt;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? new Date(session.startedAt) : parsed;
}

/** Counts by source, so the end card can be honest about what was verified. */
export function verifiedCount(session: SessionRecord): { verified: number; self: number } {
  let verified = 0;
  let self = 0;
  for (const entry of session.completed) {
    if (entry.outcome !== "done") continue;
    if (entry.source === "evidence") verified += 1;
    else self += 1;
  }
  return { verified, self };
}

function remainingStages(session: SessionRecord): SessionStage[] {
  const seen = new Set(session.completed.map((entry) => entry.id));
  return session.stages.filter((stage) => !seen.has(stage.id));
}

/**
 * A session belongs to one day.
 *
 * On a new day, yesterday's unfinished session is closed at its last recorded
 * activity rather than deleted: "did not finish" is true and worth keeping, and
 * leaving it open would let a session from last week resume as today's.
 */
export function closeStaleSession(
  session: SessionRecord | null,
  today: string,
): { kept: SessionRecord | null; closed: SessionRecord | null } {
  if (!session) return { kept: null, closed: null };
  if (session.date === today) return { kept: session, closed: null };
  if (session.finishedAt) return { kept: null, closed: session };

  const last = session.completed.at(-1)?.at ?? session.startedAt;
  return { kept: null, closed: { ...session, finishedAt: last } };
}

// ---------------------------------------------------------------------------
// Streak
// ---------------------------------------------------------------------------

export interface Streak {
  /** Consecutive days with a finished session, counting back from today. */
  days: number;
  /** Today has no finished session yet, so the streak is alive but unearned. */
  atRisk: boolean;
  /**
   * Days inside the run that were bridged by the one-day grace rule. A number
   * above zero means the run is not literally consecutive, and the UI says so
   * instead of printing a streak that is quietly fictional.
   */
  repaired: number;
  /** Days since the last finished session, or null when there is none. */
  sinceLast: number | null;
}

/**
 * Count the run, allowing exactly one missed day per run.
 *
 * Two consecutive missed days end it. One is bridgeable — that is the point of
 * the two-minute fallback: the streak should not be a trap that punishes a
 * single bad day, and it should not be free either, so the bridged day is
 * reported as repaired.
 */
export function streakOf(
  history: ReadonlyArray<Pick<SessionRecord, "date" | "finishedAt">>,
  today: string,
  /**
   * Other days with measured study — a graded drill, a unit finished, a card
   * actually rated. Without this the streak only counted `/today` sessions and
   * told a learner who had done real work that nothing had happened.
   */
  extraDays?: Iterable<string>,
): Streak {
  const attended = new Set(
    history.filter((entry) => entry.finishedAt !== null).map((entry) => entry.date),
  );
  for (const day of extraDays ?? []) {
    if (typeof day === "string" && day) attended.add(day);
  }

  if (attended.size === 0) return { days: 0, atRisk: false, repaired: 0, sinceLast: null };

  // Most recent attendance, as a day offset from today.
  let sinceLast: number | null = null;
  let probe = today;
  for (let offset = 0; offset < 400; offset += 1) {
    if (attended.has(probe)) {
      sinceLast = offset;
      break;
    }
    probe = shiftDate(probe, -1);
  }

  if (sinceLast === null) return { days: 0, atRisk: false, repaired: 0, sinceLast: null };
  // Three days or more without a session is not a streak with a day off; it is over.
  if (sinceLast > 1) return { days: 0, atRisk: false, repaired: 0, sinceLast };

  let days = 0;
  let repaired = 0;
  let gaps = 0;
  let cursor = sinceLast === 0 ? today : shiftDate(today, -1);

  for (let offset = 0; offset < 400; offset += 1) {
    if (attended.has(cursor)) {
      days += 1;
      // A gap only counts as bridged once a later day is actually found; a
      // trailing gap is just the walk ending.
      repaired += gaps;
      gaps = 0;
    } else {
      gaps += 1;
      if (gaps >= 2) break;
    }
    cursor = shiftDate(cursor, -1);
  }

  return { days, atRisk: sinceLast !== 0, repaired, sinceLast };
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

const STAGE_KINDS: readonly StageKind[] = ["review", "lesson", "drill", "tutor", "immersion", "break"];
const OUTCOMES: readonly StageOutcome[] = ["done", "skipped"];

function isDateKey(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function isIso(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function parseStage(value: unknown): SessionStage | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (typeof record.id !== "string" || record.id.length === 0 || record.id.length > 64) return null;
  if (!STAGE_KINDS.includes(record.kind as StageKind)) return null;
  if (typeof record.title !== "string" || record.title.length === 0) return null;
  if (typeof record.reason !== "string") return null;
  if (typeof record.minutes !== "number" || !Number.isFinite(record.minutes)) return null;
  if (typeof record.href !== "string" || !record.href.startsWith("/")) return null;
  if (typeof record.required !== "boolean") return null;

  return {
    id: record.id,
    kind: record.kind as StageKind,
    title: record.title,
    reason: record.reason,
    minutes: Math.max(1, Math.round(record.minutes)),
    href: record.href,
    required: record.required,
  };
}

function parseCompleted(value: unknown): CompletedStage | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (typeof record.id !== "string" || !isIso(record.at)) return null;
  if (!OUTCOMES.includes(record.outcome as StageOutcome)) return null;
  if (typeof record.minutes !== "number" || !Number.isFinite(record.minutes)) return null;
  const source: StageSource = record.source === "evidence" ? "evidence" : "self";
  return {
    id: record.id,
    at: record.at,
    outcome: record.outcome as StageOutcome,
    minutes: Math.max(0, Math.round(record.minutes)),
    source,
  };
}

export function parseSession(value: unknown): SessionRecord | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (!isDateKey(record.date)) return null;
  if (!isIso(record.startedAt)) return null;
  if (record.finishedAt !== null && !isIso(record.finishedAt)) return null;
  if (typeof record.fallback !== "boolean") return null;
  if (typeof record.budgetMinutes !== "number" || !Number.isFinite(record.budgetMinutes)) return null;
  if (!Array.isArray(record.stages)) return null;

  const stages: SessionStage[] = [];
  for (const entry of record.stages) {
    const stage = parseStage(entry);
    if (!stage) return null;
    stages.push(stage);
  }

  const completed: CompletedStage[] = [];
  if (record.completed !== undefined) {
    if (!Array.isArray(record.completed)) return null;
    for (const entry of record.completed) {
      const done = parseCompleted(entry);
      if (!done) return null;
      completed.push(done);
    }
  }

  // A cursor past the end would leave a session stuck with nothing to do; the
  // parser closes it instead, which is also what a half-written record means.
  const openStage = completed.length < stages.length;
  return {
    date: record.date,
    startedAt: record.startedAt,
    finishedAt: openStage ? null : (record.finishedAt as string | null),
    stages,
    completed,
    fallback: record.fallback,
    budgetMinutes: Math.max(1, Math.round(record.budgetMinutes)),
  };
}

export interface StoredState {
  /** Today's session, if one is open. */
  current: SessionRecord | null;
  /** Finished and abandoned sessions, newest last. */
  history: SessionRecord[];
}

export function parseState(text: string | null): StoredState {
  const empty: StoredState = { current: null, history: [] };
  if (!text) return empty;

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return empty;
  }
  if (!raw || typeof raw !== "object") return empty;

  const record = raw as { current?: unknown; history?: unknown };
  const current = record.current ? parseSession(record.current) : null;
  const history: SessionRecord[] = [];
  if (Array.isArray(record.history)) {
    for (const entry of record.history) {
      const session = parseSession(entry);
      if (session) history.push(session);
    }
  }

  // Today's session stays `current` even when finished: the end card has to
  // survive a reload, and a finished session must not be restartable the same
  // day. `settle` moves it to history once the date rolls over.
  return {
    current,
    history: history.slice(-SESSION_HISTORY_LIMIT),
  };
}

/**
 * Every recorded session, oldest first: history plus today's, if there is one.
 * The streak counts finished sessions from this list.
 */
export function attendanceOf(state: StoredState): SessionRecord[] {
  return state.current ? [...state.history, state.current] : state.history;
}
