/**
 * Locally completed units.
 *
 * Lessons are playable without an account, so completion has to be recorded in
 * the browser as well as (optionally) in Supabase. The planner reads this set
 * to pick the next unit instead of sending every guest back to unit 1.
 */

export const COMPLETED_UNITS_KEY = "dao.units.v1";
const MAX_UNITS = 500;
const UNIT_ID = /^hsk[1-7]-u\d{3}$/;

/**
 * Completion is a fact about progress; turning it into review cards is the
 * review module's job. This registry is the one handoff between the two, so an
 * observer (the unit page, which holds that unit's words) can seed review
 * without every completion UI having to know about FSRS.
 */
export type UnitCompletedListener = (unitId: string) => void;

const completedListeners = new Set<UnitCompletedListener>();

/** Subscribe to successful completions. Returns an unsubscribe function. */
export function onUnitCompleted(listener: UnitCompletedListener): () => void {
  completedListeners.add(listener);
  return () => {
    completedListeners.delete(listener);
  };
}

function announceCompletion(unitId: string): void {
  for (const listener of [...completedListeners]) {
    try {
      listener(unitId);
    } catch {
      // Seeding review must never undo a completion that was already saved.
    }
  }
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

export function parseCompletedUnits(raw: string | null): string[] {
  if (!raw) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(value.filter((entry): entry is string => typeof entry === "string" && UNIT_ID.test(entry))),
  ].slice(-MAX_UNITS);
}

export function readCompletedUnits(storage?: Storage): string[] {
  const store = storageOf(storage);
  if (!store) return [];
  try {
    return parseCompletedUnits(store.getItem(COMPLETED_UNITS_KEY));
  } catch {
    return [];
  }
}

export function markUnitComplete(unitId: string, storage?: Storage): string[] {
  const store = storageOf(storage);
  const units = readCompletedUnits(storage);
  if (!store || !UNIT_ID.test(unitId) || units.includes(unitId)) return units;
  const next = [...units, unitId].slice(-MAX_UNITS);
  try {
    store.setItem(COMPLETED_UNITS_KEY, JSON.stringify(next));
  } catch {
    // Blocked storage means the completion did not happen; report the truth.
    return units;
  }
  announceCompletion(unitId);
  return next;
}

export function isUnitComplete(unitId: string, storage?: Storage): boolean {
  return readCompletedUnits(storage).includes(unitId);
}

export function clearCompletedUnits(storage?: Storage): void {
  const store = storageOf(storage);
  if (!store) return;
  try {
    store.removeItem(COMPLETED_UNITS_KEY);
  } catch {
    // Ignore.
  }
}
