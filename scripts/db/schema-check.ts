#!/usr/bin/env tsx
/**
 * The schema, exercised.
 *
 * `pnpm verify:ci` can prove that the TypeScript compiles and the app builds.
 * It cannot prove that `hsk_item_progress` exists, that row-level security is
 * switched on, or that one learner cannot read another's cards — yet that is
 * the only thing standing between two accounts and a data leak. Until this file
 * existed, no migration in `scripts/` had ever been applied to a database by
 * anything in this repository, and no policy had ever been evaluated: the
 * DB-backed routes were unproven code paths by construction.
 *
 * This applies the real migration set to a throwaway database and asserts the
 * behaviour the routes depend on, as the roles PostgREST actually uses:
 *
 *   - every table the application queries exists;
 *   - every table in `public` has RLS enabled, because a table without it is
 *     readable by anyone holding the anon key;
 *   - content is readable signed out, because the product is free forever;
 *   - learner rows are visible to their owner and to nobody else;
 *   - the exact upsert `POST /api/review/answer` runs round-trips.
 *
 * `DAO_TEST_DATABASE_URL` defaults to `postgres://localhost/postgres`, which
 * uses the local OS role (`psql` on a Homebrew install). CI sets it to the
 * `postgres` service account. Either way the account must be allowed to
 * `DROP DATABASE`/`CREATE DATABASE`.
 */

import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("../..", import.meta.url).pathname;
const ADMIN_URL =
  process.env.DAO_TEST_DATABASE_URL ?? "postgres://localhost/postgres";
const SCRATCH = "dao_schema_test";

/**
 * The scratch database, reached the same way as the admin connection.
 *
 * This used to be `psql([SCRATCH, ...])`, which connects over psql's default —
 * a unix socket as the OS user. That worked on a laptop with a local server and
 * failed on CI, where the database is a TCP service under another role: every
 * statement after `CREATE DATABASE` said "connection to server on socket
 * /var/run/postgresql/.s.PGSQL.5432 failed". One connection string, one place
 * to change it.
 */
const SCRATCH_URL = (() => {
  const url = new URL(ADMIN_URL);
  url.pathname = `/${SCRATCH}`;
  return url.toString();
})();

const MIGRATIONS = [
  "scripts/001_create_schema.sql",
  "scripts/003_create_curriculum_schema.sql",
  "scripts/004_create_lexicon_schema.sql",
  "scripts/005_create_character_schema.sql",
  "scripts/006_create_radical_game_schema.sql",
  "scripts/008_fix_user_learning_path_rls.sql",
  "scripts/009_fix_lexicon_rls_for_seeding.sql",
  "scripts/010_fix_game_progress_rls.sql",
  "scripts/011_hsk_spine_schema.sql",
  "scripts/012_lessons_public_read.sql",
  "scripts/013_public_content_rls.sql",
  "scripts/014_atlas_evidence.sql",
  "scripts/015_delete_own_account.sql",
  "scripts/016_practice_log.sql",
  "scripts/017_explicit_grants.sql",
];

/** Tables the product queries. A missing one is a 500 at run time, not a build error. */
const REQUIRED_TABLES = [
  "profiles",
  "lessons",
  "user_progress",
  "conversation_sessions",
  "hsk_units",
  "hsk_words",
  "hsk_characters",
  "hsk_grammar_points",
  "hsk_unit_words",
  "hsk_unit_grammar",
  "hsk_item_progress",
  "hsk_lesson_sessions",
  "characters",
  "character_definitions",
  "character_components",
  "character_learning_aids",
  "chinese_lexicon",
  "learning_radicals",
  "user_radical_progress",
  "user_game_progress",
  "user_achievements",
  "practice_sessions",
  "user_learning_path",
  "objective_completions",
  "atlas_evidence",
  "practice_attempts",
];

/** Content a signed-out reader must reach, because every lesson is free. */
const PUBLIC_TABLES = [
  "hsk_units",
  "hsk_words",
  "hsk_characters",
  "hsk_grammar_points",
  "hsk_unit_words",
  "hsk_unit_grammar",
  "characters",
  "chinese_lexicon",
  "learning_radicals",
  "lessons",
  "curriculum_modules",
  "learning_objectives",
];

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const LESSON = "33333333-3333-4333-8333-333333333333";
const RADICAL = "44444444-4444-4444-8444-444444444444";

const failures: string[] = [];
let checked = 0;

function psql(args: string[], input?: string): string {
  return execFileSync("psql", args, {
    input,
    encoding: "utf8",
    stdio: ["pipe", "pipe", "pipe"],
  });
}

interface Role {
  role?: "anon" | "authenticated" | "service_role";
  sub?: string;
}

/** Run one statement as a PostgREST role, with claims set the way the API sets them. */
function sql(statement: string, as: Role = {}): string {
  const lines = ["SET client_min_messages = warning;"];
  if (as.role) {
    lines.push(`SET ROLE ${as.role};`);
    // `SET` rather than `set_config()`: the function returns a row, which would
    // land in the output this helper is used to compare.
    const claims = JSON.stringify({ sub: as.sub ?? null, role: as.role });
    lines.push(`SET request.jwt.claims = '${claims}';`);
  }
  const script = `${lines.join("\n")}\n${statement}\n`;
  return psql([SCRATCH_URL, "-v", "ON_ERROR_STOP=1", "-tA", "-q", "-f", "-"], script).trim();
}

/**
 * Read the schema itself, as the database owner and with no claims set.
 *
 * Separate from `sql()` because that helper exists to *act as a learner*; asking
 * `pg_class` who is allowed to see it is a different question and must not be
 * answered through a role or a JWT.
 */
function sqlString(statement: string): string {
  return psql([SCRATCH_URL, "-v", "ON_ERROR_STOP=1", "-tA", "-q", "-f", "-"], statement).trim();
}

function check(description: string, body: () => void): void {
  checked += 1;
  try {
    body();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    failures.push(`${description} — ${message.split("\n")[0]}`);
  }
}

function expect(description: string, statement: string, expected: string, as: Role = {}): void {
  check(description, () => {
    const actual = sql(statement, as);
    if (actual !== expected) throw new Error(`expected "${expected}", got "${actual}"`);
  });
}

function expectAllowed(description: string, statement: string, as: Role = {}): void {
  check(description, () => {
    sql(statement, as);
  });
}

function expectRefused(description: string, statement: string, as: Role = {}): void {
  check(description, () => {
    try {
      const output = sql(statement, as);
      throw new Error(`it succeeded (returned "${output}")`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.startsWith("it succeeded")) throw error;
      // Three different refusals, and the difference is the point. A policy or a
      // grant means "not yours"; a foreign key means "that parent does not
      // exist"; a check constraint means "this value is not a row". Each is a
      // real refusal, and each is a different bug when it fires unexpectedly —
      // so all three count as refused, and anything else (a typo in a column
      // name, a missing table) still fails the check rather than passing it.
      if (
        !/permission denied|row-level security|violates foreign key|violates check constraint/i.test(
          message,
        )
      ) {
        throw new Error(`refused for the wrong reason: ${message.split("\n")[0]}`);
      }
    }
  });
}

// ---------------------------------------------------------------------------
// Build a database from the migrations, the way a deploy would.
// ---------------------------------------------------------------------------

psql([ADMIN_URL, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP DATABASE IF EXISTS ${SCRATCH}`]);
psql([ADMIN_URL, "-v", "ON_ERROR_STOP=1", "-q", "-c", `CREATE DATABASE ${SCRATCH}`]);
psql([SCRATCH_URL, "-v", "ON_ERROR_STOP=1", "-q", "-f", join(ROOT, "scripts/db/supabase-shim.sql")]);

for (const migration of MIGRATIONS) {
  try {
    psql([SCRATCH_URL, "-v", "ON_ERROR_STOP=1", "-q", "-f", join(ROOT, migration)]);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`migration failed: ${migration}\n${message.split("\n").slice(0, 8).join("\n")}`);
    process.exit(1);
  }
}

// Supabase grants these before application code runs. RLS, not a missing GRANT,
// must be what decides access — so grant everything and let the policies fail.
psql([
  SCRATCH_URL,
  "-v",
  "ON_ERROR_STOP=1",
  "-q",
  "-c",
  "GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;",
  "-c",
  "GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;",
]);

// Parents for the foreign keys, written as the database owner (which bypasses
// RLS, as a migration or a service-role seed does).
sql(`INSERT INTO auth.users (id, email) VALUES ('${A}', 'a@example.test'), ('${B}', 'b@example.test');`);
sql(`INSERT INTO public.lessons (id, title, level, lesson_type, speaking_style, content, order_index)
     VALUES ('${LESSON}', 'Canary lesson', 'HSK1', 'vocabulary', 'formal', '{}'::jsonb, 0);`);
sql(`INSERT INTO public.learning_objectives (id, objective_id, title, level, order_index)
     VALUES ('55555555-5555-4555-8555-555555555555', 'canary-obj', 'Canary', 'HSK1', 0);`);
sql(`INSERT INTO public.learning_radicals (id, radical, meaning)
     VALUES ('${RADICAL}', '氵', 'water');`);

// ---------------------------------------------------------------------------
// 1. The schema the routes assume
// ---------------------------------------------------------------------------

for (const table of REQUIRED_TABLES) {
  expect(`table public.${table} exists`, `SELECT to_regclass('public.${table}') IS NOT NULL;`, "t");
}

expect(
  "every table in public has RLS enabled",
  `SELECT coalesce(string_agg(relname, ', ' ORDER BY relname), '') FROM pg_class c
     JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity;`,
  "",
);

expect(
  "no public table is left without a policy",
  `SELECT coalesce(string_agg(c.relname, ', ' ORDER BY c.relname), '') FROM pg_class c
     JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind = 'r'
       AND NOT EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid);`,
  "",
);

// ---------------------------------------------------------------------------
// 1b. Table privileges are stated, not inherited
// ---------------------------------------------------------------------------

/**
 * Every table in `public`, split by who may touch it at all.
 *
 * RLS decides which *rows* a caller sees. These grants decide whether the caller
 * may address the table in the first place, and they are the layer that a
 * migration set has to state for itself: Supabase's `anon`/`authenticated`
 * privileges arrive through default privileges on the dashboard's role, and a
 * database built by `scripts/db/migrate.ts` gets none of them. Policies that are
 * correct on a table nobody may read produce `permission denied`, not a row.
 *
 * Kept in step with `017_explicit_grants.sql`, which also refuses to run if a
 * table is in neither list. The two lists are duplicated on purpose: this copy is
 * the assertion, and the migration's copy is the action.
 */
const CONTENT_PRIVILEGE_TABLES = [
  "characters",
  "character_components",
  "character_decomposition",
  "character_definitions",
  "character_etymology",
  "character_examples",
  "character_learning_aids",
  "character_variants",
  "chinese_lexicon",
  "grammar_patterns",
  "pronunciation_patterns",
  "word_relationships",
  "learning_radicals",
  "curriculum_milestones",
  "curriculum_modules",
  "daily_challenges",
  "learning_objectives",
  "lessons",
  "hsk_characters",
  "hsk_content_versions",
  "hsk_grammar_points",
  "hsk_tasks",
  "hsk_topics",
  "hsk_unit_grammar",
  "hsk_unit_words",
  "hsk_units",
  "hsk_words",
];

const LEARNER_PRIVILEGE_TABLES = [
  "profiles",
  "user_progress",
  "user_learning_path",
  "objective_completions",
  "vocabulary_progress",
  "user_radical_progress",
  "user_game_progress",
  "user_achievements",
  "user_daily_challenges",
  "practice_sessions",
  "conversation_sessions",
  "hsk_item_progress",
  "hsk_lesson_sessions",
  "atlas_evidence",
  "practice_attempts",
];

const classifiedTables = new Set([...CONTENT_PRIVILEGE_TABLES, ...LEARNER_PRIVILEGE_TABLES]);

expect(
  "every table in public is classified as content or learner state",
  `SELECT coalesce(string_agg(tablename, ', ' ORDER BY tablename), '') FROM pg_tables
     WHERE schemaname = 'public'
       AND tablename NOT IN (${[...classifiedTables].map((t) => `'${t}'`).join(", ")});`,
  "",
);

/**
 * Compare the database's grant matrix with the model above.
 *
 * Deferred to the end of the run, because the ambient `GRANT ALL` this harness
 * applies to model Supabase's dashboard would otherwise drown out the answer.
 * Section 7 strips every grant and replays `017_explicit_grants.sql` alone, which
 * is the condition a database built by `scripts/db/migrate.ts` is actually in.
 */
function checkPrivilegeMatrix(): void {
  const actual = sqlString(`
    SELECT string_agg(
             t.tablename || '=' || a.privs || '/' || u.privs,
             E'\\n' ORDER BY t.tablename
           )
    FROM pg_tables t
    CROSS JOIN LATERAL (
      SELECT coalesce((SELECT string_agg(g.privilege_type, ',' ORDER BY g.privilege_type)
                       FROM information_schema.role_table_grants g
                       WHERE g.table_schema = 'public' AND g.table_name = t.tablename
                         AND g.grantee = 'anon'), '-') AS privs
    ) a
    CROSS JOIN LATERAL (
      SELECT coalesce((SELECT string_agg(g.privilege_type, ',' ORDER BY g.privilege_type)
                       FROM information_schema.role_table_grants g
                       WHERE g.table_schema = 'public' AND g.table_name = t.tablename
                         AND g.grantee = 'authenticated'), '-') AS privs
    ) u
    WHERE t.schemaname = 'public';`);

  // Nobody signed out accesses a learner table; nothing in the app's reach gets
  // `TRUNCATE` or `REFERENCES`. Content is SELECT-only for both roles: the seed
  // scripts connect with the service key, so no session needs INSERT.
  const expected = [...classifiedTables]
    .sort()
    .map((table) =>
      LEARNER_PRIVILEGE_TABLES.includes(table)
        ? `${table}=-/DELETE,INSERT,SELECT,UPDATE`
        : `${table}=SELECT/SELECT`,
    )
    .join("\n");

  check("grant matrix matches the stated privilege model", () => {
    if (actual !== expected) {
      const got = new Map(actual.split("\n").map((line) => [line.split("=")[0], line]));
      const want = new Map(expected.split("\n").map((line) => [line.split("=")[0], line]));
      const diff = [...want.keys()].filter((table) => got.get(table) !== want.get(table));
      throw new Error(
        diff.length === 0
          ? `table set differs: got ${got.size} tables, expected ${want.size}`
          : diff.map((table) => `${table}: got "${got.get(table) ?? "(absent)"}"`).join("; "),
      );
    }
  });
}

// ---------------------------------------------------------------------------
// 2. Content is readable signed out, and writable only by the service role
// ---------------------------------------------------------------------------

for (const table of PUBLIC_TABLES) {
  expectAllowed(`anon can read ${table}`, `SELECT count(*) FROM public.${table};`, { role: "anon" });
}

expectRefused(
  "anon cannot write content",
  `INSERT INTO public.learning_radicals (id, radical, meaning) VALUES (gen_random_uuid(), 'x', 'x');`,
  { role: "anon" },
);

expectRefused(
  "a signed-in learner cannot write content",
  `INSERT INTO public.learning_radicals (id, radical, meaning) VALUES (gen_random_uuid(), 'x', 'x');`,
  { role: "authenticated", sub: A },
);

expectAllowed(
  "the service role can write content",
  `INSERT INTO public.learning_radicals (id, radical, meaning) VALUES (gen_random_uuid(), 'y', 'y');`,
  { role: "service_role" },
);

// `009` used to grant INSERT to `auth.uid() IS NOT NULL`, which is every
// signed-in learner. Permissive policies are OR'd, so one such arm makes the
// table writable by anyone with a session. The concrete attempt above only
// covers the tables this harness can seed; this invariant covers all of them.
expect(
  "no write policy admits every signed-in learner",
  `SELECT coalesce(string_agg(tablename || '.' || policyname, ', ' ORDER BY tablename), '')
     FROM pg_policies
     WHERE schemaname = 'public'
       AND cmd IN ('INSERT', 'UPDATE', 'DELETE', 'ALL')
       AND (
         coalesce(with_check, '') IN ('true', '(auth.uid() IS NOT NULL)', 'auth.uid() IS NOT NULL')
         OR coalesce(qual, '') IN ('true', '(auth.uid() IS NOT NULL)', 'auth.uid() IS NOT NULL')
       );`,
  "",
);

// ---------------------------------------------------------------------------
// 3. A learner's own rows, and nobody else's
// ---------------------------------------------------------------------------

// Each canary is written by its owner through the policy, so this also proves
// the insert policy accepts the shape the application writes.
const CANARIES: Array<{ table: string; insert: string; visible: string }> = [
  // `001_create_schema.sql` installs `handle_new_user`, so inserting into
  // `auth.users` has already created this profile. The canary is the update
  // path rather than an insert that could only ever collide.
  { table: "profiles", insert: `UPDATE public.profiles SET display_name = 'Canary A' WHERE id = '${A}'`, visible: `SELECT count(*) FROM public.profiles WHERE id = '${A}'` },
  { table: "hsk_item_progress", insert: `INSERT INTO public.hsk_item_progress (user_id, item_kind, item_id) VALUES ('${A}', 'word', 'canary')`, visible: `SELECT count(*) FROM public.hsk_item_progress WHERE user_id = '${A}'` },
  { table: "hsk_lesson_sessions", insert: `INSERT INTO public.hsk_lesson_sessions (user_id, unit_id) VALUES ('${A}', 'hsk1-u001')`, visible: `SELECT count(*) FROM public.hsk_lesson_sessions WHERE user_id = '${A}'` },
  { table: "user_progress", insert: `INSERT INTO public.user_progress (user_id, lesson_id) VALUES ('${A}', '${LESSON}')`, visible: `SELECT count(*) FROM public.user_progress WHERE user_id = '${A}'` },
  { table: "user_game_progress", insert: `INSERT INTO public.user_game_progress (user_id) VALUES ('${A}')`, visible: `SELECT count(*) FROM public.user_game_progress WHERE user_id = '${A}'` },
  { table: "user_radical_progress", insert: `INSERT INTO public.user_radical_progress (user_id, radical_id) VALUES ('${A}', '${RADICAL}')`, visible: `SELECT count(*) FROM public.user_radical_progress WHERE user_id = '${A}'` },
  { table: "practice_sessions", insert: `INSERT INTO public.practice_sessions (user_id, session_type) VALUES ('${A}', 'drill')`, visible: `SELECT count(*) FROM public.practice_sessions WHERE user_id = '${A}'` },
  { table: "conversation_sessions", insert: `INSERT INTO public.conversation_sessions (user_id, speaking_style, conversation_log) VALUES ('${A}', 'casual', '[]'::jsonb)`, visible: `SELECT count(*) FROM public.conversation_sessions WHERE user_id = '${A}'` },
  { table: "user_learning_path", insert: `INSERT INTO public.user_learning_path (user_id) VALUES ('${A}')`, visible: `SELECT count(*) FROM public.user_learning_path WHERE user_id = '${A}'` },
  { table: "objective_completions", insert: `INSERT INTO public.objective_completions (user_id, objective_id) VALUES ('${A}', 'canary-obj')`, visible: `SELECT count(*) FROM public.objective_completions WHERE user_id = '${A}'` },
  { table: "atlas_evidence", insert: `INSERT INTO public.atlas_evidence (user_id, milestone_id, status, source, measurement, measured_at) VALUES ('${A}', 'sound.tones-isolated', 'passed', 'tone-drill', '9 of 10', now())`, visible: `SELECT count(*) FROM public.atlas_evidence WHERE user_id = '${A}'` },
  { table: "user_achievements", insert: `INSERT INTO public.user_achievements (user_id, achievement_type, achievement_tier, achievement_name) VALUES ('${A}', 'streak', 'bronze', 'Canary')`, visible: `SELECT count(*) FROM public.user_achievements WHERE user_id = '${A}'` },
  { table: "practice_attempts", insert: `INSERT INTO public.practice_attempts (user_id, fingerprint, at, kind, band, correct) VALUES ('${A}', 'canary|tone|1', now(), 'tone', 1, true)`, visible: `SELECT count(*) FROM public.practice_attempts WHERE user_id = '${A}'` },
];

for (const { table, insert } of CANARIES) {
  expectAllowed(`learner A can write their own row in ${table}`, `${insert};`, { role: "authenticated", sub: A });
}

expect(
  "learner A's profile update reaches exactly one row",
  `WITH touched AS (
     UPDATE public.profiles SET display_name = 'Canary A' WHERE id = '${A}' RETURNING 1
   ) SELECT count(*)::text FROM touched;`,
  "1",
  { role: "authenticated", sub: A },
);

for (const { table, visible } of CANARIES) {
  expect(`learner A can read their own row in ${table}`, `${visible};`, "1", { role: "authenticated", sub: A });
  expect(`learner B cannot read A's row in ${table}`, `${visible};`, "0", { role: "authenticated", sub: B });
  expect(`anon reads no rows from ${table}`, `SELECT count(*) FROM public.${table};`, "0", { role: "anon" });
}

expectRefused(
  "learner B cannot insert a row that claims to be A's",
  `INSERT INTO public.hsk_item_progress (user_id, item_kind, item_id) VALUES ('${A}', 'word', 'forged');`,
  { role: "authenticated", sub: B },
);

expectRefused(
  "anon cannot insert a learner row",
  `INSERT INTO public.hsk_item_progress (user_id, item_kind, item_id) VALUES ('${A}', 'word', 'anon');`,
  { role: "anon" },
);

expect(
  "learner B cannot update A's row",
  `WITH updated AS (
     UPDATE public.hsk_item_progress SET reps = 99 WHERE user_id = '${A}' RETURNING 1
   ) SELECT count(*)::text FROM updated;`,
  "0",
  { role: "authenticated", sub: B },
);

// ---------------------------------------------------------------------------
// 4. The exact statement POST /api/review/answer runs
// ---------------------------------------------------------------------------

const UPSERT = (owner: string) => `INSERT INTO public.hsk_item_progress
    (user_id, item_kind, item_id, stability, difficulty, reps, lapses, last_review, due, state, updated_at)
  VALUES ('${owner}', 'word', 'canary', 3.2, 5.1, 2, 0, now(), now() + interval '3 days', 'review', now())
  ON CONFLICT (user_id, item_kind, item_id) DO UPDATE SET
    stability = excluded.stability, difficulty = excluded.difficulty, reps = excluded.reps,
    lapses = excluded.lapses, last_review = excluded.last_review, due = excluded.due,
    state = excluded.state, updated_at = excluded.updated_at;`;

expectAllowed("the review answer upsert round-trips for its owner", UPSERT(A), {
  role: "authenticated",
  sub: A,
});

expect(
  "the upsert updated the card in place instead of inserting a second one",
  `SELECT count(*)::text || '/' || max(reps)::text FROM public.hsk_item_progress WHERE user_id = '${A}' AND item_id = 'canary';`,
  "1/2",
  { role: "authenticated", sub: A },
);

expectRefused("learner A cannot upsert a card owned by B", UPSERT(B), {
  role: "authenticated",
  sub: A,
});

// ---------------------------------------------------------------------------
// 4b. Evidence merges on when the work happened, not when it synced
// ---------------------------------------------------------------------------

// The conflict rule in the plan is "max evidence, never last-write-wins". If a
// second device that has been offline pushes `atlas_evidence` unguarded, its
// older record replaces a newer one and a week of progress disappears. The guard
// lives in the statement, so it is asserted here rather than in a client merge
// function that a different client could skip.
// PostgREST issues a plain `ON CONFLICT ... DO UPDATE`, with no WHERE clause.
// That is the statement the trigger has to defend, so that is what is exercised.
const pushEvidence = (at: string, status: string) => `INSERT INTO public.atlas_evidence
    (user_id, milestone_id, status, source, measurement, measured_at)
  VALUES ('${A}', 'sound.connected-speech', '${status}', 'tone-drill', 'canary', '${at}')
  ON CONFLICT (user_id, milestone_id) DO UPDATE SET
    status = excluded.status, source = excluded.source,
    measurement = excluded.measurement, measured_at = excluded.measured_at;`;

expectAllowed(
  "evidence from 2026-11-01 is stored",
  pushEvidence("2026-11-01T09:00:00Z", "passed"),
  { role: "authenticated", sub: A },
);

expectAllowed(
  "an older record arriving later is accepted and ignored",
  pushEvidence("2026-10-01T09:00:00Z", "failed"),
  { role: "authenticated", sub: A },
);

expect(
  "the newer record survived the older one",
  `SELECT status || '/' || to_char(measured_at AT TIME ZONE 'UTC', 'YYYY-MM-DD')
     FROM public.atlas_evidence
     WHERE user_id = '${A}' AND milestone_id = 'sound.connected-speech';`,
  "passed/2026-11-01",
  { role: "authenticated", sub: A },
);

expectAllowed(
  "a newer record replaces it",
  pushEvidence("2026-12-01T09:00:00Z", "failed"),
  { role: "authenticated", sub: A },
);

expect(
  "a later failure records a regression, not a completed milestone",
  `SELECT status || '/' || to_char(measured_at AT TIME ZONE 'UTC', 'YYYY-MM-DD')
     FROM public.atlas_evidence
     WHERE user_id = '${A}' AND milestone_id = 'sound.connected-speech';`,
  "failed/2026-12-01",
  { role: "authenticated", sub: A },
);

// Cards, the same way: `POST /api/sync` upserts whatever the device sends, and
// the trigger is what stops a stale device from rewinding a card.
// The practice log is append-only, so the only rule the database has to hold is
// that a replay is a no-op. The route inserts with `ON CONFLICT DO NOTHING`;
// this proves that phrase does what it says for the unique key it relies on —
// a second push of the same fingerprint must not raise and must not add a row.
const pushAttempt = (fingerprint: string, at: string) => `INSERT INTO public.practice_attempts
  (user_id, fingerprint, at, kind, band, correct)
  VALUES ('${A}', '${fingerprint}', '${at}', 'tone', 1, true)
  ON CONFLICT (user_id, fingerprint) DO NOTHING`;

const pushCard = (lastReview: string, reps: string) => `INSERT INTO public.hsk_item_progress
    (user_id, item_kind, item_id, stability, difficulty, reps, lapses, last_review, due, state)
  VALUES ('${A}', 'word', 'sync-canary', 1, 5, ${reps}, 0, '${lastReview}', '2027-01-01T00:00:00Z', 'review')
  ON CONFLICT (user_id, item_kind, item_id) DO UPDATE SET
    stability = excluded.stability, reps = excluded.reps,
    last_review = excluded.last_review, due = excluded.due, state = excluded.state;`;

expectAllowed("a reviewed card is stored", pushCard("2026-11-10T09:00:00Z", "4"), {
  role: "authenticated",
  sub: A,
});

expectAllowed(
  "a stale card from an offline device is accepted and ignored",
  pushCard("2026-11-01T09:00:00Z", "2"),
  { role: "authenticated", sub: A },
);

expect(
  "the card keeps the later review",
  `SELECT reps::text || '/' || to_char(last_review AT TIME ZONE 'UTC', 'YYYY-MM-DD')
     FROM public.hsk_item_progress WHERE user_id = '${A}' AND item_id = 'sync-canary';`,
  "4/2026-11-10",
  { role: "authenticated", sub: A },
);

expectAllowed("a practice row is stored", pushAttempt("canary|tone|1", "2026-11-02T09:00:00Z"), {
  role: "authenticated",
  sub: A,
});

expectAllowed(
  "a replayed practice row is accepted and changes nothing",
  pushAttempt("canary|tone|1", "2026-11-02T09:00:00Z"),
  { role: "authenticated", sub: A },
);

expect(
  "the replay added no second row, because the union is a set",
  `SELECT count(*)::text FROM public.practice_attempts
     WHERE user_id = '${A}' AND fingerprint = 'canary|tone|1';`,
  "1",
  { role: "authenticated", sub: A },
);

expectRefused(
  "learner B cannot write a practice row as learner A",
  `INSERT INTO public.practice_attempts (user_id, fingerprint, at, kind, band, correct)
   VALUES ('${A}', 'forged|tone|1', now(), 'tone', 1, true);`,
  { role: "authenticated", sub: B },
);

expectRefused(
  "a practice row outside the syllabus bands is refused",
  `INSERT INTO public.practice_attempts (user_id, fingerprint, at, kind, band, correct)
   VALUES ('${A}', 'canary|band|9', now(), 'tone', 9, true);`,
  { role: "authenticated", sub: A },
);

// ---------------------------------------------------------------------------
// Deleting an account deletes the account
// ---------------------------------------------------------------------------

// `/settings` tells a learner their account and everything in it can be deleted,
// and `delete_own_account()` does the only thing it can: `DELETE FROM auth.users`.
// Every learner table therefore has to cascade from that row. A table that
// references `auth.users` without `ON DELETE CASCADE` makes the promise false in
// the one situation where being wrong is unrecoverable — the learner is gone, the
// rows are not, and nobody is left to complain.
//
// This is a ratchet rather than a one-off: the tables are correct today, and the
// check exists so that the next one added is not silently exempt.
expect(
  "every table that references a user deletes with that user",
  `SELECT coalesce(string_agg(conrelid::regclass::text, ', ' ORDER BY 1), '')
     FROM pg_constraint
     WHERE contype = 'f'
       AND confrelid = 'auth.users'::regclass
       AND confdeltype <> 'c';`,
  "",
);

expect(
  "no table keeps a user_id with nothing to delete it by",
  `SELECT coalesce(string_agg(c.relname, ', ' ORDER BY 1), '')
     FROM pg_class c
     JOIN pg_namespace n ON n.oid = c.relnamespace
     JOIN pg_attribute a ON a.attrelid = c.oid
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
      AND a.attname = 'user_id'
      AND NOT EXISTS (
        SELECT 1 FROM pg_constraint k
         WHERE k.conrelid = c.oid AND k.contype = 'f' AND k.confrelid = 'auth.users'::regclass
      );`,
  "",
);

expectRefused(
  "learner B cannot record evidence against learner A",
  `INSERT INTO public.atlas_evidence (user_id, milestone_id, status, source, measurement, measured_at)
   VALUES ('${A}', 'grammar.bei', 'passed', 'grammar-drill', 'x', now());`,
  { role: "authenticated", sub: B },
);

expect(
  "the status column only accepts passed or failed",
  `SELECT count(*)::text FROM pg_constraint
     WHERE conrelid = 'public.atlas_evidence'::regclass AND contype = 'c'
       AND pg_get_constraintdef(oid) LIKE '%passed%';`,
  "1",
);

// ---------------------------------------------------------------------------
// 5. The columns the routes name in their queries
// ---------------------------------------------------------------------------

// PostgREST turns `.select("a,b,c")` into SQL that fails at run time for a
// column that does not exist — a 500 the compiler cannot see. The review queue
// names its columns through `PROGRESS_COLUMNS`, so the harness reads that
// constant rather than restating it: change one without the other and this
// fails.
const reviewSource = readFileSync(join(ROOT, "lib/review/session.ts"), "utf8");
const progressColumns = reviewSource.match(/PROGRESS_COLUMNS\s*=\s*"([^"]+)"/)?.[1];
if (!progressColumns) {
  console.error("could not read PROGRESS_COLUMNS from lib/review/session.ts");
  process.exit(1);
}

const ROUTE_COLUMNS: Record<string, string[]> = {
  hsk_item_progress: progressColumns.split(",").map((name) => name.trim()),
  // `app/api/lessons/session/[sessionId]/route.ts` reads and writes these.
  hsk_lesson_sessions: [
    "id", "user_id", "unit_id", "started_at", "ended_at",
    "duration_seconds", "segments_completed", "payload",
  ],
  // `app/api/characters/search/route.ts` filters on these and embeds the rest.
  characters: ["character", "hsk_level", "frequency_rank"],
};

for (const [table, columns] of Object.entries(ROUTE_COLUMNS)) {
  expect(
    `every column the routes name exists on ${table}`,
    `SELECT coalesce(string_agg(wanted, ', ' ORDER BY wanted), '')
       FROM unnest(ARRAY[${columns.map((c) => `'${c}'`).join(",")}]) AS wanted
       WHERE NOT EXISTS (
         SELECT 1 FROM pg_attribute
         WHERE attrelid = 'public.${table}'::regclass AND attname = wanted
           AND attnum > 0 AND NOT attisdropped
       );`,
    "",
  );
}

// ---------------------------------------------------------------------------
// 5b. Every column the whole codebase names, checked against the schema
// ---------------------------------------------------------------------------
//
// The list above is hand-maintained, and hand-maintained lists are how
// `/progress` ordered `practice_sessions` by `session_date` — a column no
// migration creates — for months. PostgREST rejects the query, the page's
// `const { data } = await …` leaves `data` null, and the section simply does not
// render. Nothing said so.
//
// So the scan is not a list: it reads every `.from("table")` chain in `app/`,
// `lib/` and `components/`, collects the literal columns those chains select,
// filter, order or write, and asks the database. A dynamic column (a variable)
// is skipped, which is the one blind spot, and it is the blind spot no static
// check can close.
const SOURCE_ROOTS = ["app", "lib", "components"];

function sourceFiles(relative: string, found: string[] = []): string[] {
  let entries;
  try {
    entries = readdirSync(join(ROOT, relative), { withFileTypes: true });
  } catch {
    return found;
  }
  for (const entry of entries) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const path = `${relative}/${entry.name}`;
    if (entry.isDirectory()) sourceFiles(path, found);
    else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.includes(".test.")) found.push(path);
  }
  return found;
}

function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

/**
 * One query chain: from `.from("table")` to the next `.from(`, so a filter that
 * belongs to the following query is not attributed to this one.
 */
function queryChains(source: string): Array<{ table: string; body: string }> {
  const text = stripComments(source);
  const starts: Array<{ index: number; table: string }> = [];
  const pattern = /\.from\(\s*["'`]([a-z_]+)["'`]\s*\)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) starts.push({ index: match.index, table: match[1] });
  return starts.map((entry, position) => ({
    table: entry.table,
    body: text.slice(entry.index, starts[position + 1]?.index ?? text.length),
  }));
}

/** Literal column names a chain reads or writes. */
function namedColumns(body: string): string[] {
  const found = new Set<string>();

  // `.order("col")`, `.eq("col", …)`, and friends. `.or()` is an expression, so
  // it is not read here; its columns are covered when the same query also
  // selects or filters a literal.
  const filters = /\.(order|eq|neq|gt|gte|lt|lte|like|ilike|is|in)\(\s*["'`]([a-zA-Z0-9_]+)["'`]/g;
  let match: RegExpExecArray | null;
  while ((match = filters.exec(body)) !== null) found.add(match[2]);

  // `.select("a,b,c")`. An embedded resource (`table(*)`) is not a column.
  const selects = /\.select\(\s*["'`]([^"'`]+)["'`]/g;
  while ((match = selects.exec(body)) !== null) {
    for (const token of match[1].split(",")) {
      const name = token.trim();
      if (!name || name === "*" || /[()*]/.test(name)) continue;
      found.add(name);
    }
  }

  // `.insert({ … })` / `.upsert({ … })`: top-level keys are columns. Nested keys
  // belong to a jsonb value (`payload: { events: [] }`) and are not.
  const writes = /\.(insert|upsert)\(\s*\{/g;
  while ((match = writes.exec(body)) !== null) {
    let depth = 1;
    let index = match.index + match[0].length;
    const start = index;
    while (index < body.length && depth > 0) {
      if (body[index] === "{") depth += 1;
      else if (body[index] === "}") depth -= 1;
      index += 1;
    }
    let nested = 0;
    for (const token of body
      .slice(start, index - 1)
      .matchAll(/"[^"]*"|'[^']*'|`[^`]*`|[{}[\]]|([a-zA-Z_][a-zA-Z0-9_]*)\s*:/g)) {
      const text = token[0];
      if (text === "{" || text === "[") nested += 1;
      else if (text === "}" || text === "]") nested -= 1;
      else if (nested === 0 && token[1]) found.add(token[1]);
    }
  }

  return [...found];
}

const PUBLIC_TABLES_FROM_DB = new Set(
  sqlString(
    `SELECT relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r';`,
  )
    .split("\n")
    .filter(Boolean),
);

// One query for the whole schema, not one per column: the scan below names a few
// hundred columns and a subprocess each would make the gate slow enough to skip.
const COLUMNS_BY_TABLE = new Map<string, Set<string>>();
for (const table of PUBLIC_TABLES_FROM_DB) {
  const columns = sqlString(
    `SELECT attname FROM pg_attribute
      WHERE attrelid = 'public.${table}'::regclass AND attnum > 0 AND NOT attisdropped;`,
  )
    .split("\n")
    .filter(Boolean);
  COLUMNS_BY_TABLE.set(table, new Set(columns));
}

const unknownTables: string[] = [];
const missingColumns: string[] = [];
let chainsScanned = 0;

for (const file of SOURCE_ROOTS.flatMap((root) => sourceFiles(root))) {
  for (const { table, body } of queryChains(readFileSync(join(ROOT, file), "utf8"))) {
    chainsScanned += 1;
    if (!PUBLIC_TABLES_FROM_DB.has(table)) {
      unknownTables.push(`${file} queries ${table}`);
      continue;
    }
    const columns = COLUMNS_BY_TABLE.get(table)!;
    for (const column of namedColumns(body)) {
      if (!columns.has(column)) missingColumns.push(`${file}: ${table}.${column}`);
    }
  }
}

// Guards the scan itself: a refactor that stopped matching would make both
// assertions below pass by finding nothing at all.
check(`the column scan found query chains (${chainsScanned})`, () => {
  if (chainsScanned < 50) throw new Error(`only ${chainsScanned} chains found; the scanner has drifted`);
});

check("every table the code queries exists", () => {
  if (unknownTables.length > 0) throw new Error(unknownTables.join(" | "));
});

check(`every column the code names exists (${chainsScanned} queries)`, () => {
  if (missingColumns.length > 0) {
    const shown = missingColumns.slice(0, 10).join(" | ");
    const rest = missingColumns.length > 10 ? ` | … ${missingColumns.length} total` : "";
    throw new Error(shown + rest);
  }
});

// ---------------------------------------------------------------------------
// 5b. Deleting your own account is exactly that narrow
// ---------------------------------------------------------------------------

// The Settings page promises account deletion. `delete_own_account()` is
// `SECURITY DEFINER` so a deployment never needs a service-role key in a route
// handler; the identity comes from `auth.uid()`, so these checks are the whole
// security argument. They run last: deleting learner A takes A's canary rows
// with it, which is the behaviour being proved.

expectRefused("anon cannot execute account deletion", "SELECT public.delete_own_account();", {
  role: "anon",
});

check("a signed-in caller with no subject cannot delete anything", () => {
  const script = [
    "SET client_min_messages = warning;",
    "SET ROLE authenticated;",
    `SET request.jwt.claims = '{"sub":null,"role":"authenticated"}';`,
    "SELECT public.delete_own_account();",
  ].join("\n");
  try {
    const output = psql([SCRATCH_URL, "-v", "ON_ERROR_STOP=1", "-tA", "-q", "-f", "-"], script).trim();
    throw new Error(`it succeeded (returned "${output}")`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.startsWith("it succeeded")) throw error;
    if (!/not signed in/.test(message)) {
      throw new Error(`refused for the wrong reason: ${message.split("\n")[0]}`);
    }
  }
});

expect("a learner can delete their own account", "SELECT public.delete_own_account();", "t", {
  role: "authenticated",
  sub: A,
});
expect("the deleted account is gone", `SELECT count(*) FROM auth.users WHERE id = '${A}';`, "0");
expect(
  "account deletion cascades to the learner's rows",
  `SELECT count(*) FROM public.hsk_item_progress WHERE user_id = '${A}';`,
  "0",
);
expect(
  "account deletion leaves other learners alone",
  `SELECT count(*) FROM auth.users WHERE id = '${B}';`,
  "1",
);

// ---------------------------------------------------------------------------
// 7. The deploy path: grants come from the migration set, not the dashboard
// ---------------------------------------------------------------------------

/**
 * Strip every grant the harness gave `anon`/`authenticated` and replay only
 * `017_explicit_grants.sql`.
 *
 * This is the state `scripts/db/migrate.ts` leaves a database in. `postgres` has
 * no default privileges here, so a table created by a migration is addressable by
 * neither role — policies and all. Production never noticed because its tables
 * were created in the dashboard, whose role does have them; a rebuild from these
 * files would have failed every learner read with `permission denied`, and the
 * local harness agreed with production because it granted `ALL` itself.
 */
psql([
  SCRATCH_URL,
  "-v",
  "ON_ERROR_STOP=1",
  "-q",
  "-c",
  "REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;",
]);

psql([SCRATCH_URL, "-v", "ON_ERROR_STOP=1", "-q", "-f", join(ROOT, "scripts/017_explicit_grants.sql")]);

checkPrivilegeMatrix();

expect(
  "a signed-out reader still reaches content after the grants are restated",
  `SELECT count(*) FROM public.hsk_units;`,
  "0",
  { role: "anon" },
);

expectRefused(
  "a signed-out caller still cannot read learner state after the grants are restated",
  `SELECT count(*) FROM public.atlas_evidence;`,
  { role: "anon" },
);

// ---------------------------------------------------------------------------
// 6. Report
// ---------------------------------------------------------------------------

if (failures.length > 0) {
  console.error(`\n${failures.length} of ${checked} schema checks failed:\n`);
  for (const failure of failures) console.error(`  x ${failure}`);
  process.exit(1);
}

console.log(
  `schema ok: ${checked} checks across ${MIGRATIONS.length} migrations and ${REQUIRED_TABLES.length} tables`,
);
