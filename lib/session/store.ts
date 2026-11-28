/**
 * Session persistence.
 *
 * One key holds today's open session and the history, so a single read is
 * enough to render the runner and compute the streak, and a single write keeps
 * them consistent. localStorage can be absent (private mode, SSR, a test), and
 * every failure here is recoverable: an unreadable store means "no session",
 * never a crash on the one screen that is supposed to start the day.
 */

import {
  SESSION_HISTORY_LIMIT,
  SESSION_KEY,
  parseState,
  type SessionRecord,
  type StoredState,
} from "@/lib/session/model";

function storageOf(explicit?: Storage): Storage | null {
  if (explicit) return explicit;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readState(storage?: Storage): StoredState {
  const store = storageOf(storage);
  if (!store) return { current: null, history: [] };
  try {
    return parseState(store.getItem(SESSION_KEY));
  } catch {
    return { current: null, history: [] };
  }
}

export function writeState(state: StoredState, storage?: Storage): void {
  const store = storageOf(storage);
  if (!store) return;
  try {
    store.setItem(
      SESSION_KEY,
      JSON.stringify({
        current: state.current,
        history: state.history.slice(-SESSION_HISTORY_LIMIT),
      }),
    );
  } catch {
    // Quota or a blocked store: the session still works for this page view.
  }
}

/**
 * Put a session at the cursor.
 *
 * A finished session stays `current` until the day rolls over, so the end card
 * survives a reload and the same day cannot be started twice.
 */
export function saveCurrent(state: StoredState, session: SessionRecord | null, storage?: Storage): StoredState {
  const next: StoredState = { current: session, history: state.history };
  writeState(next, storage);
  return next;
}

/**
 * Close a session that belongs to an earlier day.
 *
 * Called on load. Yesterday's unfinished session becomes history rather than
 * being resumed as today's — a session is one day's commitment, and silently
 * resurrecting it would make the streak count work that never happened.
 */
export function settle(state: StoredState, today: string, storage?: Storage): StoredState {
  if (!state.current || state.current.date === today) return state;

  const last = state.current.completed.at(-1)?.at ?? state.current.startedAt;
  const closed: SessionRecord = { ...state.current, finishedAt: last };
  const next: StoredState = {
    current: null,
    history: [...state.history, closed].slice(-SESSION_HISTORY_LIMIT),
  };
  writeState(next, storage);
  return next;
}
