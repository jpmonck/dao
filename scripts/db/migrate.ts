#!/usr/bin/env tsx
/**
 * Apply the schema to a database that is not this laptop.
 *
 * Until now the only documented way to set up a database was "paste these files
 * into the Supabase SQL editor", and the file that lists them
 * (`run-all-migrations.sql`) uses `\i`, which is a psql command the SQL editor
 * does not have. So the instructions worked only for someone with a local
 * Postgres, and a deployment's schema was whatever had been pasted, in whatever
 * order, by whoever remembered. Migration 013 shipped and was never applied
 * anywhere for exactly this reason.
 *
 * This runner is the missing path: one command, one connection string, every
 * numbered script in order, and a ledger so a re-run is a no-op instead of a
 * second attempt at history.
 *
 *   DAO_DATABASE_URL=postgres://… pnpm db:migrate
 *   DAO_DATABASE_URL=postgres://… pnpm db:migrate --dry-run
 *
 * Use the direct database connection string from the Supabase dashboard
 * (Settings → Database → Connection string → URI), not the REST endpoint and not
 * the pooler: DDL over a transaction-mode pooler is not reliable. The password in
 * it is a secret; do not commit it.
 *
 * `SUPABASE_DB_URL` and `DATABASE_URL` are accepted as fallbacks so the command
 * works with whatever the platform already injects.
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { numberedScripts } from "../../lib/build/migration-list";

const ROOT = new URL("../..", import.meta.url).pathname;

const URL_FROM_ENV =
  process.env.DAO_DATABASE_URL ?? process.env.SUPABASE_DB_URL ?? process.env.DATABASE_URL;

const DRY_RUN = process.argv.includes("--dry-run");

const LEDGER = `
CREATE TABLE IF NOT EXISTS public._dao_migrations (
  name        TEXT PRIMARY KEY,
  applied_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

function fail(message: string): never {
  console.error(`db:migrate: ${message}`);
  process.exit(1);
}

if (!URL_FROM_ENV) {
  fail(
    "no database URL. Set DAO_DATABASE_URL to the direct Postgres connection string\n" +
      "  (Supabase dashboard → Settings → Database → Connection string → URI).",
  );
}

const CONNECTION = URL_FROM_ENV;

function redact(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.password) parsed.password = "…";
    return parsed.toString();
  } catch {
    return "(unparseable)";
  }
}

function psql(script: string): string {
  try {
    return execFileSync(
      "psql",
      [CONNECTION, "-v", "ON_ERROR_STOP=1", "-tA", "-q", "-f", "-"],
      { input: script, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] },
    ).trim();
  } catch (error) {
    const stderr =
      error && typeof error === "object" && "stderr" in error
        ? String((error as { stderr: unknown }).stderr)
        : String(error);
    throw new Error(stderr.trim() || "psql failed");
  }
}

// `psql` is not a Node dependency, and a missing binary produces a confusing
// spawn error rather than "install Postgres".
try {
  execFileSync("psql", ["--version"], { stdio: "ignore" });
} catch {
  fail("psql is not installed or not on PATH. Install the Postgres client (brew install libpq).");
}

const URL_HOST = redact(CONNECTION);

let applied: Set<string>;
try {
  // Fail early and clearly: an unreachable database should say so, not print a
  // migration list that was never sent.
  psql("SELECT 1;");

  // Every migration references `auth.users`, because progress belongs to a
  // learner. Supabase provides `auth`; a plain Postgres does not. Applying the
  // shim makes this command work against a scratch cluster as well as a
  // deployment, and says so, because a database with a fake `auth` schema is
  // usable but is not Supabase.
  const hasAuth = psql("SELECT count(*) FROM pg_namespace WHERE nspname = 'auth';");
  if (hasAuth !== "1") {
    if (process.argv.includes("--no-shim")) {
      fail("this database has no `auth` schema and it is not Supabase; --no-shim was given");
    }
    console.log("db:migrate: no `auth` schema — applying scripts/db/supabase-shim.sql first");
    console.log("  (this database is not Supabase; the shim stands in for its auth tables)");
    psql(readFileSync(join(ROOT, "scripts/db/supabase-shim.sql"), "utf8"));
  }

  psql(LEDGER);
  applied = new Set(
    psql("SELECT name FROM public._dao_migrations ORDER BY name;")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean),
  );
} catch (error) {
  fail(`could not connect to ${URL_HOST}\n  ${(error as Error).message}`);
}

const migrations = numberedScripts(ROOT);
if (migrations.length === 0) {
  fail("found no numbered migrations in scripts/; refusing to report success on an empty list");
}

const pending = migrations.filter((path) => !applied.has(path));

console.log(`db:migrate: ${URL_HOST}`);
console.log(`  ${migrations.length} migrations, ${migrations.length - pending.length} already applied`);

if (pending.length === 0) {
  console.log("  nothing to do");
  process.exit(0);
}

for (const path of pending) console.log(`  pending  ${path}`);

if (DRY_RUN) {
  console.log("  (dry run: nothing was sent)");
  process.exit(0);
}

for (const path of pending) {
  const body = readFileSync(join(ROOT, path), "utf8");
  // One transaction per migration: a script that fails halfway leaves the
  // database on the previous version rather than in a state that is neither.
  // The ledger row is written inside the same transaction, so a crash between
  // the DDL and the bookkeeping cannot happen.
  const script = [
    "BEGIN;",
    body,
    `INSERT INTO public._dao_migrations (name) VALUES ('${path.replace(/'/g, "''")}')
       ON CONFLICT (name) DO NOTHING;`,
    "COMMIT;",
  ].join("\n");

  process.stdout.write(`  applying ${path} … `);
  try {
    psql(script);
    console.log("ok");
  } catch (error) {
    console.log("failed");
    fail(`${path} was rolled back\n  ${(error as Error).message}`);
  }
}

console.log(`db:migrate: applied ${pending.length} migration(s)`);
