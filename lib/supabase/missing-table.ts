/**
 * "This table is not in the database yet."
 *
 * The HSK spine tables live in `scripts/011_hsk_spine_schema.sql`. They are not
 * created by anything at deploy time, so a project that never ran that file
 * answers every query with a PostgREST "not found in the schema cache" (or
 * Postgres 42P01), which the client library surfaces as a plain error.
 *
 * That is an operator problem, not a learner problem. The route says 503 with
 * the file to run, and the page falls back to the browser copy of the data, so
 * the learner is never shown a SQL instruction or an empty screen.
 */

export const SPINE_MIGRATION = "scripts/011_hsk_spine_schema.sql";

interface SupabaseError {
  code?: string | null;
  message?: string | null;
  details?: string | null;
  hint?: string | null;
}

export function isMissingTable(error: SupabaseError | null | undefined): boolean {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST205") return true;
  const text = `${error.message ?? ""} ${error.details ?? ""}`;
  return /does not exist|schema cache|could not find the table/i.test(text);
}

/** The sentence an operator reads, naming the table and the file that creates it. */
export function missingTableMessage(table: string): string {
  return `${table} is not available in this database. Apply ${SPINE_MIGRATION} to this Supabase project.`;
}
