/**
 * Memory stories the learner writes for a radical.
 *
 * The story drill used to call Supabase, do nothing with the result, and then
 * tell the learner "Story saved". Nothing was saved anywhere: reload the page
 * and the paragraph was gone. Stories are private study notes, and studying
 * needs no account, so they belong in the browser beside the rest of progress
 * (`dao.*` keys), not behind a login.
 *
 * Shape: one JSON object mapping radical id -> story. 300 stories at 500
 * characters is far past what anyone writes here, and the caps exist so a
 * runaway value cannot wedge the storage quota for the rest of the app.
 */

export const RADICAL_STORIES_KEY = "dao.radical-stories.v1";

const MAX_STORIES = 300;
const MAX_LENGTH = 500;

const RADICAL_ID = /^[\p{L}]{1,4}$/u;

function storageOf(explicit?: Storage): Storage | null {
  if (explicit) return explicit;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** A tolerant parse: a corrupt or foreign value reads as "no stories yet". */
export function parseStories(raw: string | null): Record<string, string> {
  if (!raw) return {};
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};

  const out: Record<string, string> = {};
  for (const [id, story] of Object.entries(value as Record<string, unknown>)) {
    if (!RADICAL_ID.test(id)) continue;
    if (typeof story !== "string") continue;
    const text = story.trim();
    if (!text) continue;
    out[id] = text.slice(0, MAX_LENGTH);
  }
  return out;
}

export function readStories(storage?: Storage): Record<string, string> {
  const store = storageOf(storage);
  if (!store) return {};
  try {
    return parseStories(store.getItem(RADICAL_STORIES_KEY));
  } catch {
    return {};
  }
}

/** The learner's story for one radical, or null if they have not written one. */
export function storyFor(radicalId: string, storage?: Storage): string | null {
  return readStories(storage)[radicalId] ?? null;
}

/**
 * Save a story and report whether it landed. A failed write must not be shown
 * as "saved": blocked storage is a real state (private mode, full quota).
 */
export function saveStory(radicalId: string, story: string, storage?: Storage): boolean {
  if (!RADICAL_ID.test(radicalId)) return false;
  const text = story.trim();
  if (!text) return false;

  const store = storageOf(storage);
  if (!store) return false;

  const stories = readStories(storage);
  stories[radicalId] = text.slice(0, MAX_LENGTH);

  // Keep the newest entries if the table ever outgrows the cap.
  const entries = Object.entries(stories);
  const trimmed =
    entries.length > MAX_STORIES
      ? Object.fromEntries(entries.slice(entries.length - MAX_STORIES))
      : stories;

  try {
    store.setItem(RADICAL_STORIES_KEY, JSON.stringify(trimmed));
    return true;
  } catch {
    return false;
  }
}

export function clearStory(radicalId: string, storage?: Storage): void {
  const store = storageOf(storage);
  if (!store) return;
  const stories = readStories(storage);
  if (!(radicalId in stories)) return;
  delete stories[radicalId];
  try {
    store.setItem(RADICAL_STORIES_KEY, JSON.stringify(stories));
  } catch {
    // Nothing to recover; the caller shows the previous text either way.
  }
}
