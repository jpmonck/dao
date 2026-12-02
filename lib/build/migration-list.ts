/**
 * The one list of migrations, in one place.
 *
 * Four things have to agree about which SQL a database needs: the numbered files
 * on disk, `run-all-migrations.sql`, the CI schema harness, and whatever applies
 * the migrations to a real deployment. The first three are compared by
 * `lib/build/migrations.test.ts`; this module is what they are compared *with*,
 * and `scripts/db/migrate.ts` reads it too, so a migration cannot be added to
 * three of the four and missed by the one that touches production.
 *
 * Seeds are data, not schema, and are applied by a human with a reason.
 */

import { readdirSync } from "node:fs";
import { join } from "node:path";

export const SEEDS: ReadonlySet<string> = new Set([
  "scripts/002_seed_initial_lessons.sql",
  "scripts/007_seed_initial_radicals.sql",
]);

/** Numbered schema scripts on disk, in apply order. */
export function numberedScripts(root: string): string[] {
  return readdirSync(join(root, "scripts"))
    .filter((name) => /^\d{3}_.+\.sql$/.test(name))
    .map((name) => `scripts/${name}`)
    .filter((path) => !SEEDS.has(path))
    .sort();
}
