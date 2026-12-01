/**
 * The radical corpus, shipped with the app.
 *
 * `/learn` is a content route: a signed-out learner must be able to open it and
 * practise. It used to fetch `learning_radicals`, which is empty on the live
 * project, so the page said "No radicals found in database" and every card was
 * missing. The seed (`scripts/007_seed_initial_radicals.sql`) is the source of
 * truth for the facts; this module reads the repo copy of that seed and never
 * touches the network.
 *
 * Progress is separate and stays in the browser (`dao.radicals.v1`, written by
 * `lib/practice/local-progress.ts`). There is no account read here: a failed
 * table read cannot remove a radical, because there is no table read.
 */

import radicalsJson from "@/content/practice/radicals.json";
import type { RadicalEntry } from "@/content/schema";

/**
 * The corpus is committed JSON, and `lib/practice/radicals.test.ts` validates
 * every row against `RadicalEntrySchema` on each CI run. Validating it again in
 * the browser meant shipping ~110 kB of zod to `/learn` and `/today` for a file
 * that cannot fail at runtime — the same data, parsed on every visit. One cheap
 * structural assertion covers the only real hazard: a bad import shape.
 */
const corpus: unknown = radicalsJson;

if (!Array.isArray(corpus) || corpus.length === 0) {
  // A malformed corpus is a build-time bug, not a runtime state. Say so rather
  // than rendering a partial practice set.
  throw new Error("content/practice/radicals.json is not a non-empty array");
}

/** Every radical, in the seed's insertion order. */
export const RADICALS: ReadonlyArray<RadicalEntry> = Object.freeze(
  corpus as RadicalEntry[],
);
export const RADICAL_COUNT = RADICALS.length;

const BY_ID = new Map(RADICALS.map((entry) => [entry.id, entry] as const));
const SEED_ORDER = new Map(
  RADICALS.map((entry, index) => [entry.id, index] as const),
);

export function findRadical(id: string): RadicalEntry | null {
  return BY_ID.get(id) ?? null;
}

/**
 * The order the old database query asked for: unlocked level, then difficulty,
 * then the seed's own order so equal rows never shuffle between renders.
 */
export function radicalsInPracticeOrder(): RadicalEntry[] {
  return [...RADICALS].sort((left, right) => {
    return (
      left.unlocked_at_level - right.unlocked_at_level ||
      left.difficulty_level - right.difficulty_level ||
      (SEED_ORDER.get(left.id) ?? 0) - (SEED_ORDER.get(right.id) ?? 0)
    );
  });
}

/**
 * The practice set for one learner.
 *
 * `remoteByRadical` is an optional account copy. It is merged by the caller and
 * can never filter the corpus: a rejected or empty read leaves every radical in
 * place. This is the shape a future sync can use without making content depend
 * on the network again.
 */
export function practiceSet(
  remoteByRadical: ReadonlyMap<string, { mastery?: number }> = new Map(),
): Array<RadicalEntry & { mastery: number }> {
  return radicalsInPracticeOrder().map((entry) => ({
    ...entry,
    mastery: remoteByRadical.get(entry.id)?.mastery ?? 0,
  }));
}
