/**
 * The repair the next session starts from.
 *
 * A scorecard that leaves nothing behind is a report, not practice. The loop
 * saves the single hardest line — what the recogniser heard, which characters
 * did not land, and which tones they carry — and the next visit puts it above
 * the new loop as a warm-up.
 *
 * Stored in the browser beside the other `dao.*` state, never sent anywhere. It
 * is not evidence and is not read by `measureMilestones`: it is a plan for the
 * learner, not a claim about them.
 */

import { normaliseExchangeId } from "./exchange-id";
import type { SpeakingRepair } from "./score";

export const SPEAKING_REPAIR_KEY = "dao.speaking.repair.v1";

function storageOf(explicit?: Storage): Storage | null {
  if (explicit) return explicit;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function parse(raw: string | null): SpeakingRepair | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.at !== "string" || Number.isNaN(Date.parse(record.at))) return null;
  if (typeof record.exchangeId !== "string" || record.exchangeId.length === 0) return null;
  if (typeof record.unitId !== "string" || record.unitId.length === 0) return null;
  if (typeof record.hanzi !== "string" || record.hanzi.length === 0) return null;
  if (typeof record.pinyin !== "string") return null;
  if (typeof record.en !== "string") return null;
  if (typeof record.why !== "string" || record.why.length === 0) return null;

  const tones = Array.isArray(record.tones)
    ? record.tones.filter(
        (tone): tone is number =>
          typeof tone === "number" && Number.isInteger(tone) && tone >= 1 && tone <= 4,
      )
    : [];

  return {
    at: record.at,
    // Legacy repair: older builds used `#` as the sub-id separator, which the
    // practice log never stored. Normalise it here so an outstanding warm-up
    // still matches a spoken row written with the current `.` spelling.
    exchangeId: normaliseExchangeId(record.exchangeId),
    unitId: record.unitId,
    hanzi: record.hanzi,
    pinyin: record.pinyin,
    en: record.en,
    why: record.why,
    tones,
    ...(typeof record.typed === "boolean" ? { typed: record.typed } : {}),
  };
}

export function readSpeakingRepair(storage?: Storage): SpeakingRepair | null {
  const store = storageOf(storage);
  if (!store) return null;
  try {
    return parse(store.getItem(SPEAKING_REPAIR_KEY));
  } catch {
    return null;
  }
}

export interface SpeakingRepairWrite {
  /** False when this browser refused to keep the repair. */
  saved: boolean;
}

export function saveSpeakingRepair(
  repair: SpeakingRepair,
  storage?: Storage,
): SpeakingRepairWrite {
  const store = storageOf(storage);
  if (!store) return { saved: false };
  try {
    store.setItem(SPEAKING_REPAIR_KEY, JSON.stringify(repair));
    return { saved: true };
  } catch {
    // A blocked or full quota must not break the scorecard.
    return { saved: false };
  }
}

export function clearSpeakingRepair(storage?: Storage): void {
  const store = storageOf(storage);
  if (!store) return;
  try {
    store.removeItem(SPEAKING_REPAIR_KEY);
  } catch {
    // Ignore.
  }
}
