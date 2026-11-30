/**
 * Learner memory held in the browser.
 *
 * There is no account requirement here on purpose: a session should be able to
 * remember you before you sign up. The stored shape is a flat attempt log, and
 * memory is always derived from it, so a change to the memory model does not
 * invalidate old stores.
 */

import { emptyMemory, recordAttempt, type LearnerMemory, type Tone } from "./memory";

const STORAGE_KEY = "dao:tutor-attempts:v1";
const MAX_ATTEMPTS = 400;

export interface StoredAttempt {
  tutorId: string;
  hanzi: string;
  pinyin: string;
  tones: Tone[];
  correct: boolean;
  at: number;
}

function isTone(value: number): value is Tone {
  return value === 0 || value === 1 || value === 2 || value === 3 || value === 4;
}

function read(): StoredAttempt[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry): entry is StoredAttempt => {
      if (!entry || typeof entry !== "object") return false;
      const candidate = entry as Partial<StoredAttempt>;
      return (
        typeof candidate.hanzi === "string" &&
        typeof candidate.pinyin === "string" &&
        Array.isArray(candidate.tones) &&
        typeof candidate.correct === "boolean"
      );
    });
  } catch {
    return [];
  }
}

function write(attempts: StoredAttempt[]): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(attempts.slice(-MAX_ATTEMPTS)));
    return true;
  } catch {
    // A full or blocked localStorage must not break a session.
    return false;
  }
}

export interface TutorMemoryWrite {
  /** False when this browser refused to keep the attempt. */
  saved: boolean;
}

/** Replay the attempt log into a memory, so the model only lives in one place. */
export function loadMemory(learnerId = "local-learner", level = 1): LearnerMemory {
  let memory = emptyMemory(learnerId);
  memory.level = level;
  for (const attempt of read()) {
    memory = recordAttempt(memory, {
      hanzi: attempt.hanzi,
      pinyin: attempt.pinyin,
      tones: attempt.tones.filter(isTone),
      correct: attempt.correct,
    });
  }
  return memory;
}

export function saveAttempt(attempt: Omit<StoredAttempt, "at">): TutorMemoryWrite {
  const attempts = read();
  attempts.push({ ...attempt, at: Date.now() });
  return { saved: write(attempts) };
}

export function clearAttempts(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore.
  }
}
