import { isMissingTable, missingTableMessage } from "@/lib/supabase/missing-table";

/**
 * How a sync write failed, and whether that failure may cost the whole round trip.
 *
 * The three arrays are written independently, but the round trip is one request:
 * a handler that returns an error for any one table also cancels the pull, and
 * the pull is the half that repairs the *other* device. That is not a neutral
 * loss — it is the wrong half to lose, and it happens in exactly the state it is
 * most likely to happen in, a deployment that is behind the code.
 *
 * So there are three outcomes, not two:
 *
 *  - `ok` — the rows went in.
 *  - `unavailable` — the table does not exist yet. The migration is unapplied;
 *    nothing is broken, and refusing the pull over it would punish a learner for
 *    a deploy they cannot see. Reported in the response and skipped.
 *  - `failed` — a real error. Still an error status, because a transient database
 *    fault will usually take the pull down with it, and a client that retries is
 *    better served by knowing.
 */
export type WriteOutcome =
  | { kind: "ok" }
  | { kind: "unavailable"; message: string }
  | { kind: "failed" };

export function classifyWriteError(
  error: { code?: string; message?: string } | null,
  table: string,
): WriteOutcome {
  if (!error) return { kind: "ok" };
  if (isMissingTable(error)) return { kind: "unavailable", message: missingTableMessage(table) };
  return { kind: "failed" };
}
