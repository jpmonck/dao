/**
 * Ids minted by the speaking review loop.
 *
 * Both must satisfy `isStorableId` (`lib/drills/local-log.ts`) because they are
 * stored in `dao.*` records. The hash keeps a readable prefix while staying
 * below the 48-character limit even when the source id is at its maximum.
 */

import { isStorableId } from "@/lib/drills/local-log";

/** FNV-1a, base 36. Deterministic and short; not a security hash. */
export function shortHash(value: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36);
}

function randomSuffix(): string {
  return Math.random().toString(36).slice(2, 6).padEnd(4, "0");
}

export function mintSpeakingAttemptId(seed: string, atMs = Date.now()): string {
  const stamp = Math.max(0, Math.trunc(atMs)).toString(36);
  const candidate = `say.${shortHash(seed)}.${stamp}`;
  return isStorableId(candidate) ? candidate : `say.${stamp}.${randomSuffix()}`;
}

export function mintTeacherReviewId(attemptId: string, atMs = Date.now()): string {
  const stamp = Math.max(0, Math.trunc(atMs)).toString(36);
  const candidate = `rev.${shortHash(attemptId)}.${stamp}`;
  return isStorableId(candidate) ? candidate : `rev.${stamp}.${randomSuffix()}`;
}
