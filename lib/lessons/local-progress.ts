/**
 * Lesson completion that belongs to this browser.
 *
 * The legacy lesson page lives behind the optional account system, but its
 * work is still the learner's: a completion must not exist only as a Supabase
 * row that a paused project can refuse. The local record is written first and
 * the account write is the cross-device copy, exactly as units and review
 * cards already work (`dao.units.v1`, `dao.review.v1`).
 *
 * The shape mirrors the server's `user_progress` fields that the UI shows:
 * whether the lesson is complete, how many attempts there were, and when each
 * happened. Read validation drops malformed rows rather than throwing, and a
 * blocked or full quota fails closed — the caller must not claim a save that
 * did not happen.
 */

export const LOCAL_LESSONS_KEY = "dao.lessons.v1";
const MAX_LESSONS = 500;
const LESSON_ID = /^[\p{L}\p{N}.:_-]{1,128}$/u;

export interface LocalLessonProgress {
  completed: boolean;
  attempts: number;
  lastAttemptAt: string | null;
  completedAt: string | null;
}

export type LocalLessonMap = Record<string, LocalLessonProgress>;

export interface LocalLessonWrite {
  /** False when storage was unavailable or refused the write. */
  saved: boolean;
  lesson: LocalLessonProgress | null;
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

function iso(value: unknown): string | null {
  return typeof value === "string" && !Number.isNaN(Date.parse(value)) ? value : null;
}

function parseLesson(value: unknown): LocalLessonProgress | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.completed !== "boolean") return null;
  if (typeof record.attempts !== "number" || !Number.isInteger(record.attempts)) return null;
  if (record.attempts < 0 || record.attempts > 100_000) return null;
  return {
    completed: record.completed,
    attempts: record.attempts,
    lastAttemptAt: record.lastAttemptAt === null ? null : iso(record.lastAttemptAt),
    completedAt: record.completedAt === null ? null : iso(record.completedAt),
  };
}

export function parseLocalLessons(raw: string | null): LocalLessonMap {
  if (!raw) return {};
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return {};
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};

  const lessons: LocalLessonMap = {};
  for (const [id, entry] of Object.entries(value as Record<string, unknown>)) {
    if (!LESSON_ID.test(id)) continue;
    const lesson = parseLesson(entry);
    if (lesson) lessons[id] = lesson;
  }
  return lessons;
}

export function readLocalLessons(storage?: Storage): LocalLessonMap {
  const store = storageOf(storage);
  if (!store) return {};
  try {
    return parseLocalLessons(store.getItem(LOCAL_LESSONS_KEY));
  } catch {
    return {};
  }
}

export function readLocalLesson(
  lessonId: string,
  storage?: Storage,
): LocalLessonProgress | null {
  if (!LESSON_ID.test(lessonId)) return null;
  return readLocalLessons(storage)[lessonId] ?? null;
}

function newestFirst(entries: Array<[string, LocalLessonProgress]>): void {
  entries.sort((a, b) => {
    const left = Date.parse(a[1].lastAttemptAt ?? "") || 0;
    const right = Date.parse(b[1].lastAttemptAt ?? "") || 0;
    return right - left;
  });
}

function writeLocalLessons(lessons: LocalLessonMap, storage?: Storage): boolean {
  const store = storageOf(storage);
  if (!store) return false;
  const entries = Object.entries(lessons);
  if (entries.length > MAX_LESSONS) {
    newestFirst(entries);
    lessons = Object.fromEntries(entries.slice(0, MAX_LESSONS));
  }
  try {
    store.setItem(LOCAL_LESSONS_KEY, JSON.stringify(lessons));
    return true;
  } catch {
    return false;
  }
}

function write(lessonId: string, next: LocalLessonProgress, storage?: Storage): LocalLessonWrite {
  const lessons = readLocalLessons(storage);
  lessons[lessonId] = next;
  const saved = writeLocalLessons(lessons, storage);
  // Fail closed: a refused write must not hand back a record the caller could
  // show as saved. Callers gate their "saved" copy on `saved`.
  return { saved, lesson: saved ? next : null };
}

/**
 * Mark a lesson complete on this device.
 *
 * The attempt count only rises on the first completion, matching the server's
 * `attempts: completed ? undefined : 1`. Repeating this call after a failed
 * sync is a no-op for the count but still returns `saved: true`.
 */
export function markLessonComplete(
  lessonId: string,
  now: Date = new Date(),
  storage?: Storage,
): LocalLessonWrite {
  if (!LESSON_ID.test(lessonId)) return { saved: false, lesson: null };
  const previous = readLocalLesson(lessonId, storage);
  const at = now.toISOString();
  return write(
    lessonId,
    {
      completed: true,
      attempts: previous ? (previous.completed ? previous.attempts : previous.attempts + 1) : 1,
      lastAttemptAt: at,
      completedAt: previous?.completedAt ?? at,
    },
    storage,
  );
}

/** Record one practice-again attempt without changing completion. */
export function markLessonAttempt(
  lessonId: string,
  now: Date = new Date(),
  storage?: Storage,
): LocalLessonWrite {
  if (!LESSON_ID.test(lessonId)) return { saved: false, lesson: null };
  const previous = readLocalLesson(lessonId, storage);
  return write(
    lessonId,
    {
      completed: previous?.completed ?? false,
      attempts: (previous?.attempts ?? 0) + 1,
      lastAttemptAt: now.toISOString(),
      completedAt: previous?.completedAt ?? null,
    },
    storage,
  );
}

export function clearLocalLessons(storage?: Storage): void {
  const store = storageOf(storage);
  if (!store) return;
  try {
    store.removeItem(LOCAL_LESSONS_KEY);
  } catch {
    // Ignore.
  }
}
