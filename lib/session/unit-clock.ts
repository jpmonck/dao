/**
 * When each unit was finished.
 *
 * `dao.units.v1` is a set of unit ids and deliberately carries no timestamps;
 * it answers "what is done", not "when". That was enough until the session
 * runner had to tell a lesson finished *today* from one finished last week:
 * without a time, a unit completed before the session began marked today's
 * lesson stage done the moment the runner looked at it.
 *
 * This module is the additive half of that record. It writes a separate key
 * (`dao.units-at.v1`) next to the set, so the set's format never changes and
 * there is nothing to migrate. A missing entry is read as "completed, but not
 * by this browser's clock" — the inference treats it conservatively rather
 * than inventing a time, exactly as it does for every other stage.
 *
 * The write happens where the completion is announced (the same listener that
 * seeds review cards), so every completion path is covered without a second
 * place that has to remember to record it.
 */

export const UNIT_COMPLETED_AT_KEY = "dao.units-at.v1";

const MAX_ENTRIES = 500;
const UNIT_ID = /^hsk[1-7]-u\d{3}$/;

function storageOf(explicit?: Storage): Storage | null {
  if (explicit) return explicit;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function parse(text: string | null): Map<string, number> {
  const times = new Map<string, number>();
  if (!text) return times;

  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return times;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return times;

  for (const [id, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!UNIT_ID.test(id) || typeof raw !== "string") continue;
    const at = Date.parse(raw);
    if (Number.isFinite(at)) times.set(id, at);
  }
  return times;
}

/** Completion times by unit id, in milliseconds. Corrupt entries are dropped. */
export function readUnitCompletionTimes(storage?: Storage): Map<string, number> {
  const store = storageOf(storage);
  if (!store) return new Map();
  try {
    return parse(store.getItem(UNIT_COMPLETED_AT_KEY));
  } catch {
    return new Map();
  }
}

/**
 * Record that a unit was finished now.
 *
 * Idempotent for the same unit: the first completion is the one that counts,
 * so re-opening a unit does not move its timestamp into today's window.
 */
export function recordUnitCompletion(
  unitId: string,
  at: Date = new Date(),
  storage?: Storage,
): Map<string, number> {
  const times = readUnitCompletionTimes(storage);
  const already = times.get(unitId);
  if (already !== undefined) return times;
  if (!UNIT_ID.test(unitId)) return times;

  const store = storageOf(storage);
  const time = at.getTime();
  if (!store || !Number.isFinite(time)) return times;

  times.set(unitId, time);
  // Bound the payload the way the unit set is bounded: keep the newest.
  const trimmed = [...times.entries()]
    .sort((left, right) => right[1] - left[1])
    .slice(0, MAX_ENTRIES);

  try {
    store.setItem(
      UNIT_COMPLETED_AT_KEY,
      JSON.stringify(
        Object.fromEntries(trimmed.map(([id, value]) => [id, new Date(value).toISOString()])),
      ),
    );
  } catch {
    // A blocked store means no timestamp was recorded. The lesson stage then
    // cannot auto-complete, which is the honest failure rather than a wrong one.
  }

  return new Map(trimmed);
}

/** Forget every completion time. Used when progress is cleared. */
export function clearUnitCompletionTimes(storage?: Storage): void {
  const store = storageOf(storage);
  if (!store) return;
  try {
    store.removeItem(UNIT_COMPLETED_AT_KEY);
  } catch {
    // Ignore.
  }
}
