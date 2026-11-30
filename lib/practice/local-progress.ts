/**
 * Radical practice that belongs to this browser.
 *
 * `/learn` is a nav destination, but its practice loop was cloud-only end to
 * end: `PracticeArena` refused to start without a user id, and every answer
 * went straight to `user_radical_progress`. Signed out the counters were page
 * state; a reload erased them. That is the same failure the legacy lesson page
 * had, one surface over.
 *
 * This module is the device record: per-radical counts and mastery, plus the XP
 * the sidebar shows. It is written before any account call and read on load, so
 * an anonymous learner keeps real progress and a signed-in learner keeps it
 * when the account service is slow or paused.
 *
 * Shape is one key so the counts and the XP cannot disagree after a failed
 * second write. Unknown fields and malformed rows are dropped on read rather
 * than trusted; a blocked quota returns `saved: false`.
 */

export const LOCAL_RADICAL_KEY = "dao.radicals.v1";
export const RADICALS_CHANGED_EVENT = "dao.radicals.changed";

const MAX_RADICALS = 500;
const RADICAL_ID = /^[\p{L}\p{N}.:_-]{1,64}$/u;
const XP_PER_CORRECT = 10;

export interface LocalRadicalProgress {
  practiced: number;
  correct: number;
  /** 0–100, the same scale `user_radical_progress.mastery_level` uses. */
  mastery: number;
  lastPracticedAt: string | null;
}

export interface LocalRadicalState {
  radicals: Record<string, LocalRadicalProgress>;
  /** Total XP earned in this browser. */
  xp: number;
}

export interface LocalRadicalWrite {
  /** False when storage was unavailable or refused the write. */
  saved: boolean;
  radical: LocalRadicalProgress | null;
  xp: number;
}

export const EMPTY_RADICAL_STATE: LocalRadicalState = { radicals: {}, xp: 0 };

function storageOf(explicit?: Storage): Storage | null {
  if (explicit) return explicit;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function iso(value: unknown): string | null {
  return typeof value === "string" && !Number.isNaN(Date.parse(value)) ? value : null;
}

function count(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 1_000_000) {
    return null;
  }
  return value;
}

function parseRadical(value: unknown): LocalRadicalProgress | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const practiced = count(record.practiced);
  const correct = count(record.correct);
  if (practiced === null || correct === null || correct > practiced) return null;
  const mastery = count(record.mastery);
  if (mastery === null || mastery > 100) return null;
  return {
    practiced,
    correct,
    mastery,
    lastPracticedAt: iso(record.lastPracticedAt),
  };
}

/** Parse a raw store, dropping malformed rows. Never throws. */
export function parseLocalRadicals(raw: string | null): LocalRadicalState {
  if (!raw) return { radicals: {}, xp: 0 };
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { radicals: {}, xp: 0 };
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { radicals: {}, xp: 0 };
  }
  const record = value as Record<string, unknown>;
  const radicals: Record<string, LocalRadicalProgress> = {};
  const rows = record.radicals;
  if (typeof rows === "object" && rows !== null && !Array.isArray(rows)) {
    for (const [id, entry] of Object.entries(rows as Record<string, unknown>)) {
      if (!RADICAL_ID.test(id)) continue;
      const parsed = parseRadical(entry);
      if (parsed) radicals[id] = parsed;
    }
  }
  const xp = count(record.xp) ?? 0;
  return { radicals, xp };
}

export function readLocalRadicals(storage?: Storage): LocalRadicalState {
  const store = storageOf(storage);
  if (!store) return { radicals: {}, xp: 0 };
  try {
    return parseLocalRadicals(store.getItem(LOCAL_RADICAL_KEY));
  } catch {
    return { radicals: {}, xp: 0 };
  }
}

/** The same curve `PracticeSessionManager` uses for the account copy. */
export function levelForXp(totalXp: number): number {
  let level = 1;
  while (totalXp >= 100 * Math.pow(level, 1.5)) level += 1;
  return Math.min(level, 100);
}

function write(state: LocalRadicalState, storage?: Storage): boolean {
  const store = storageOf(storage);
  if (!store) return false;
  let radicals = state.radicals;
  const entries = Object.entries(radicals);
  if (entries.length > MAX_RADICALS) {
    entries.sort((a, b) => {
      const left = Date.parse(a[1].lastPracticedAt ?? "") || 0;
      const right = Date.parse(b[1].lastPracticedAt ?? "") || 0;
      return right - left;
    });
    radicals = Object.fromEntries(entries.slice(0, MAX_RADICALS));
  }
  try {
    store.setItem(LOCAL_RADICAL_KEY, JSON.stringify({ radicals, xp: state.xp }));
  } catch {
    return false;
  }
  announce();
  return true;
}

function announce(): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new Event(RADICALS_CHANGED_EVENT));
  } catch {
    // A missing event target is not worth failing a saved answer over.
  }
}

/**
 * Record one answered practice item.
 *
 * Local first and always. The account copy is attempted by the caller, after
 * this returns, and a failed account write cannot roll the counters back.
 */
export function recordRadicalAnswer(
  radicalId: string,
  isCorrect: boolean,
  now: Date = new Date(),
  storage?: Storage,
): LocalRadicalWrite {
  if (!RADICAL_ID.test(radicalId)) {
    return { saved: false, radical: null, xp: readLocalRadicals(storage).xp };
  }
  const state = readLocalRadicals(storage);
  const previous = state.radicals[radicalId] ?? {
    practiced: 0,
    correct: 0,
    mastery: 0,
    lastPracticedAt: null,
  };
  const practiced = previous.practiced + 1;
  const correct = previous.correct + (isCorrect ? 1 : 0);
  const radical: LocalRadicalProgress = {
    practiced,
    correct,
    mastery: Math.min(100, Math.round((correct / practiced) * 100)),
    lastPracticedAt: now.toISOString(),
  };
  const xp = state.xp + (isCorrect ? XP_PER_CORRECT : 0);
  const saved = write(
    { radicals: { ...state.radicals, [radicalId]: radical }, xp },
    storage,
  );
  return { saved, radical, xp };
}

export function clearLocalRadicals(storage?: Storage): void {
  const store = storageOf(storage);
  if (!store) return;
  try {
    store.removeItem(LOCAL_RADICAL_KEY);
  } catch {
    // Ignore.
  }
  announce();
}
