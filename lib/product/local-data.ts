/**
 * The learner's data, as a thing they can actually see and take away.
 *
 * Settings used to offer three cards that said "coming soon". A promise of a
 * privacy control is worse than no control at all, so this module backs the
 * real one: everything Dao keeps on this device lives under a `dao.` key, so
 * the whole store can be listed, downloaded as JSON, and cleared.
 *
 * Two decisions worth stating:
 *
 *  - A clear keeps `dao.theme.v1`. The theme is a display preference, and
 *    wiping progress should not flip the page into dark mode under the learner
 *    mid-delete.
 *  - A clear never touches the account system. Supabase's session token lives
 *    under `sb-*`, not `dao.*`, so "delete my local data" cannot sign anyone
 *    out by accident.
 */

/** The prefix every local store uses. `dao:` is the tutor-memory namespace. */
export const LOCAL_PREFIX = "dao.";

/** Display preferences that survive a wipe, with the reason they do. */
export const PRESERVED_ON_CLEAR: readonly string[] = ["dao.theme.v1"];

export interface LocalEntry {
  key: string;
  /** Characters of the stored string; a useful proxy for quota pressure. */
  bytes: number;
}

export interface LocalSummary {
  entries: LocalEntry[];
  /** Total stored characters across every `dao.*` key. */
  bytes: number;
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

/** True for every key this module is allowed to see, export or delete. */
export function isLocalKey(key: string): boolean {
  return key.startsWith(LOCAL_PREFIX) || key.startsWith("dao:");
}

/**
 * Keys are read by index and sorted, so the list is stable across browsers and
 * an export is byte-identical for the same data.
 */
export function listLocalKeys(storage?: Storage): string[] {
  const store = storageOf(storage);
  if (!store) return [];

  const keys: string[] = [];
  try {
    for (let index = 0; index < store.length; index += 1) {
      const key = store.key(index);
      if (key && isLocalKey(key)) keys.push(key);
    }
  } catch {
    return [];
  }
  return keys.sort();
}

/** What is stored here, without the contents. Reads every value once. */
export function summarizeLocalData(storage?: Storage): LocalSummary {
  const store = storageOf(storage);
  if (!store) return { entries: [], bytes: 0 };

  const entries: LocalEntry[] = [];
  let bytes = 0;
  for (const key of listLocalKeys(storage)) {
    let value: string | null = null;
    try {
      value = store.getItem(key);
    } catch {
      value = null;
    }
    const size = value?.length ?? 0;
    entries.push({ key, bytes: size });
    bytes += size;
  }
  return { entries, bytes };
}

export interface LocalExport {
  format: "dao-local-data";
  version: 1;
  /** ISO timestamp, passed in so the caller owns the clock. */
  exportedAt: string;
  /** Every stored key, sorted, exactly as the browser holds it. */
  data: Record<string, string>;
}

/**
 * A JSON snapshot of the local store.
 *
 * Values are copied verbatim rather than parsed: an export is a backup, and a
 * backup that "cleans up" a value it did not understand is how restores lose
 * data. A corrupt entry still exports, exactly as it was found.
 */
export function exportLocalData(exportedAt: string, storage?: Storage): LocalExport {
  const store = storageOf(storage);
  const data: Record<string, string> = {};

  if (store) {
    for (const key of listLocalKeys(storage)) {
      try {
        const value = store.getItem(key);
        if (value !== null) data[key] = value;
      } catch {
        // A blocked read is omitted from the export rather than faked as "".
      }
    }
  }

  return { format: "dao-local-data", version: 1, exportedAt, data };
}

/** A filename that sorts by date and is safe on every filesystem. */
export function exportFilename(exportedAt: string): string {
  const day = exportedAt.slice(0, 10);
  const stamp = exportedAt.replace(/[^0-9]/g, "").slice(0, 14);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return "dao-progress-export.json";
  return stamp.length >= 8 ? `dao-progress-${day}-${stamp}.json` : `dao-progress-${day}.json`;
}

export interface ClearResult {
  removed: number;
  kept: string[];
  /** Keys the browser refused to delete; surfaced instead of reported as success. */
  failed: string[];
}

/**
 * Delete every `dao.` store except the preserved preferences.
 *
 * Deletion is verified: a key that survives is reported, because "your data was
 * cleared" when it was not is the one lie this page cannot afford.
 */
export function clearLocalData(storage?: Storage): ClearResult {
  const store = storageOf(storage);
  if (!store) return { removed: 0, kept: [], failed: [] };

  const kept: string[] = [];
  const failed: string[] = [];
  let removed = 0;

  for (const key of listLocalKeys(storage)) {
    if (PRESERVED_ON_CLEAR.includes(key)) {
      kept.push(key);
      continue;
    }
    try {
      store.removeItem(key);
    } catch {
      failed.push(key);
      continue;
    }
    // Verify rather than trust: `removeItem` can throw, and a quota-pinned
    // store can silently keep the value in some webviews.
    let stillThere: string | null = null;
    try {
      stillThere = store.getItem(key);
    } catch {
      stillThere = key;
    }
    if (stillThere === null) removed += 1;
    else failed.push(key);
  }

  return { removed, kept, failed };
}

/** "12 saved entries · 48 kB" — an honest, readable size for the settings page. */
export function describeLocalData(summary: LocalSummary): string {
  if (summary.entries.length === 0) return "Nothing saved on this device yet";
  const count = summary.entries.length;
  const keys = `${count} ${count === 1 ? "saved entry" : "saved entries"}`;
  if (summary.bytes < 1024) return `${keys} · ${summary.bytes} characters`;
  return `${keys} · ${Math.round(summary.bytes / 1024)} kB`;
}
