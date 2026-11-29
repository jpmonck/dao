/**
 * One spelling for a saved exchange id.
 *
 * An exchange is `<unitId>.<turnIndex>` (see `types.ts`). The separator used to
 * be `#`, which the practice log's `isStorableId` whitelist deliberately
 * rejects: a `#` id was stripped from the row recording a spoken attempt, so a
 * real failure could never be tied back to its repair.
 *
 * A repair written by an older build can still be sitting in a learner's
 * browser as `hsk1-u001#4`. Read that as `hsk1-u001.4` so an outstanding
 * warm-up survives the upgrade rather than silently losing its provenance.
 * This function is the only place the translation lives; the practice log's
 * guard is intentionally left strict.
 *
 * Removable once no `#` id can still be in storage: when every saved repair is
 * newer than the release that began writing `.`, i.e. older than the
 * `SPEAKING_REPAIR_WINDOW_DAYS` (3-day) warm-up window after that ship.
 */
export function normaliseExchangeId(id: string): string {
  return id.replaceAll("#", ".");
}
