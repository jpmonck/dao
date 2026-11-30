/**
 * A timed exam sitting that survives a reload.
 *
 * The rule that makes this honest is small: the remaining time is stored as
 * seconds and every call to `elapse` subtracts real wall-clock time since the
 * last tick. Reloading does not make a fresh clock; it subtracts the time the
 * tab was gone. If the gap covers the rest of a section, the section locks, and
 * if it covers the rest of the paper the paper is over. That is what the real
 * exam does, and the UI says so.
 *
 * There is no pause. The real paper does not pause, and offering one would turn
 * a timed sitting into an untimed one with a decorative clock. The session is
 * still resumable: closing the tab loses time, not answers.
 *
 * Pure except for the two storage helpers; the client component supplies
 * `Date.now()`, so tests can drive the clock exactly.
 */
import type { ClientPaper, SectionKind } from "./types";

export const EXAM_SESSION_KEY = "dao.exam.session.v1";
export const EXAM_SESSION_VERSION = 1;
const MAX_ANSWER_CHARS = 4000;

export type SessionPhase = "running" | "finished" | "submitted";

export interface ExamSession {
  version: 1;
  paperId: string;
  /** ISO timestamp, shown on the result. */
  startedAt: string;
  phase: SessionPhase;
  sectionIndex: number;
  itemIndex: number;
  answers: Record<string, string>;
  /** Seconds left per section. Locked sections keep their leftover, but it is forfeited. */
  remaining: number[];
  locked: boolean[];
  /** Epoch ms of the last tick that was charged. */
  lastTickAt: number;
  /** Generated once at the start; the result page keys off it. */
  attemptId: string;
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

function isPhase(value: unknown): value is SessionPhase {
  return value === "running" || value === "finished" || value === "submitted";
}

function isWhole(value: unknown, min: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min;
}

export function createSession(paper: ClientPaper, now: number = Date.now()): ExamSession {
  const remaining = paper.sections.map((section) => Math.max(0, Math.round(section.seconds)));
  return {
    version: EXAM_SESSION_VERSION,
    paperId: paper.id,
    startedAt: new Date(now).toISOString(),
    phase: "running",
    sectionIndex: 0,
    itemIndex: 0,
    answers: {},
    remaining,
    locked: paper.sections.map(() => false),
    lastTickAt: now,
    attemptId: `${paper.id}.${now.toString(36)}`,
  };
}

/**
 * Charge real elapsed seconds to the current section, cascading into later
 * sections when the current one expires. This is the function that makes a
 * reload resume rather than restart.
 */
export function elapse(session: ExamSession, now: number): ExamSession {
  if (session.phase !== "running") return session;
  const whole = Math.floor((now - session.lastTickAt) / 1000);
  if (whole <= 0) return session;

  const remaining = [...session.remaining];
  const locked = [...session.locked];
  const total = remaining.length;
  let index = session.sectionIndex;
  let itemIndex = session.itemIndex;
  let spent = whole;

  while (spent > 0 && index < total) {
    if (locked[index]) {
      index += 1;
      itemIndex = 0;
      continue;
    }
    const left = remaining[index] ?? 0;
    if (spent < left) {
      remaining[index] = left - spent;
      spent = 0;
      break;
    }
    spent -= left;
    remaining[index] = 0;
    locked[index] = true;
    index += 1;
    itemIndex = 0;
  }

  const allLocked = locked.every(Boolean);
  const nextIndex = allLocked ? total - 1 : Math.min(index, total - 1);
  return {
    ...session,
    remaining,
    locked,
    sectionIndex: nextIndex,
    itemIndex: allLocked ? session.itemIndex : itemIndex,
    lastTickAt: session.lastTickAt + whole * 1000,
    phase: allLocked ? "finished" : "running",
  };
}

/**
 * End the current section now. Its leftover time is forfeited, not carried.
 * Locked sections cannot be revisited.
 */
export function finishSection(session: ExamSession, now: number): ExamSession {
  const charged = elapse(session, now);
  if (charged.phase !== "running") return charged;
  // If the clock expired at the same moment, the section is already locked and
  // the next one has started. Do not lock that one too.
  if (charged.sectionIndex !== session.sectionIndex || charged.locked[session.sectionIndex]) {
    return charged;
  }
  const locked = [...charged.locked];
  locked[charged.sectionIndex] = true;
  const total = locked.length;
  let next = charged.sectionIndex + 1;
  while (next < total && locked[next]) next += 1;
  if (next >= total) {
    return { ...charged, locked, phase: "finished", lastTickAt: now };
  }
  return {
    ...charged,
    locked,
    sectionIndex: next,
    itemIndex: 0,
    lastTickAt: now,
  };
}

export function answerItem(session: ExamSession, itemId: string, value: string): ExamSession {
  if (session.phase !== "running" || itemId.length === 0) return session;
  return {
    ...session,
    answers: { ...session.answers, [itemId]: value.slice(0, MAX_ANSWER_CHARS) },
  };
}

export function withItemIndex(session: ExamSession, itemIndex: number): ExamSession {
  if (session.phase !== "running") return session;
  return { ...session, itemIndex: Math.max(0, Math.floor(itemIndex)) };
}

export function markSubmitted(session: ExamSession): ExamSession {
  return session.phase === "submitted" ? session : { ...session, phase: "submitted" };
}

/** Seconds left across sections that are not locked. */
export function remainingTotal(session: ExamSession): number {
  return session.remaining.reduce(
    (sum, seconds, index) => (session.locked[index] ? sum : sum + seconds),
    0,
  );
}

/** Seconds actually used in each section, for attempt history. */
export function secondsUsed(
  paper: ClientPaper,
  session: ExamSession,
): Record<SectionKind, number> {
  const used: Record<SectionKind, number> = { listening: 0, reading: 0, writing: 0 };
  paper.sections.forEach((section, index) => {
    const left = Math.max(0, session.remaining[index] ?? 0);
    used[section.kind] = Math.max(0, Math.round(section.seconds) - left);
  });
  return used;
}

export function parseSession(raw: string | null): ExamSession | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (record.version !== EXAM_SESSION_VERSION) return null;
  if (typeof record.paperId !== "string" || record.paperId.length === 0) return null;
  if (typeof record.startedAt !== "string" || Number.isNaN(Date.parse(record.startedAt))) return null;
  if (!isPhase(record.phase)) return null;
  if (!isWhole(record.sectionIndex, 0)) return null;
  if (!isWhole(record.itemIndex, 0)) return null;
  if (!Number.isFinite(record.lastTickAt) || typeof record.lastTickAt !== "number") return null;
  if (typeof record.attemptId !== "string" || record.attemptId.length === 0) return null;
  if (!Array.isArray(record.remaining) || !Array.isArray(record.locked)) return null;
  if (record.remaining.length === 0 || record.remaining.length !== record.locked.length) return null;

  const remaining: number[] = [];
  for (const seconds of record.remaining) {
    if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) return null;
    remaining.push(Math.round(seconds));
  }
  const locked: boolean[] = [];
  for (const flag of record.locked) {
    if (typeof flag !== "boolean") return null;
    locked.push(flag);
  }
  if (record.sectionIndex >= remaining.length) return null;

  const answers: Record<string, string> = {};
  if (record.answers && typeof record.answers === "object") {
    for (const [key, entry] of Object.entries(record.answers as Record<string, unknown>)) {
      if (typeof entry !== "string") continue;
      answers[key] = entry.slice(0, MAX_ANSWER_CHARS);
    }
  }

  return {
    version: EXAM_SESSION_VERSION,
    paperId: record.paperId,
    startedAt: record.startedAt,
    phase: record.phase,
    sectionIndex: record.sectionIndex,
    itemIndex: record.itemIndex,
    answers,
    remaining,
    locked,
    lastTickAt: record.lastTickAt,
    attemptId: record.attemptId,
  };
}

export function readSession(storage?: Storage): ExamSession | null {
  const store = storageOf(storage);
  if (!store) return null;
  try {
    return parseSession(store.getItem(EXAM_SESSION_KEY));
  } catch {
    return null;
  }
}

export function writeSession(session: ExamSession, storage?: Storage): void {
  const store = storageOf(storage);
  if (!store) return;
  try {
    store.setItem(EXAM_SESSION_KEY, JSON.stringify(session));
  } catch {
    // A blocked quota must not lose the answers already in memory.
  }
}

export function clearSession(storage?: Storage): void {
  const store = storageOf(storage);
  if (!store) return;
  try {
    store.removeItem(EXAM_SESSION_KEY);
  } catch {
    // Ignore.
  }
}

/** True when a stored session belongs to the paper this page is showing. */
export function sessionFor(session: ExamSession | null, paperId: string): ExamSession | null {
  return session && session.paperId === paperId ? session : null;
}
