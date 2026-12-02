# Database setup

Two things live in a database, and they are applied differently:

- **Schema** — every numbered script in `scripts/`, from `001` to `014`. Applied
  by a command, in order, recorded in a ledger.
- **Seeds** — `002_seed_initial_lessons.sql`, `007_seed_initial_radicals.sql`,
  and the vocabulary build. Data, applied by a human with a reason.

## The one supported way: `pnpm db:migrate`

```bash
DAO_DATABASE_URL="postgres://postgres:PASSWORD@db.PROJECT.supabase.co:5432/postgres" \
  pnpm db:migrate
```

- Use the **direct** connection string, from the Supabase dashboard:
  *Settings → Database → Connection string → URI*. Not the REST endpoint, and not
  the pooler: DDL over a transaction-mode pooler is not reliable.
- The password in that URL is a secret. Do not commit it, and do not paste it
  into a chat.
- `SUPABASE_DB_URL` and `DATABASE_URL` are accepted as fallbacks, so the command
  works with whatever a platform already injects.

What it does:

1. Connects, and fails loudly if it cannot.
2. Creates `public._dao_migrations` (name, applied_at) if it is not there.
3. Lists the numbered scripts on disk that the ledger does not have, in order.
4. Applies each in **one transaction**, with its ledger row inside the same
   transaction. A script that fails is rolled back and the command exits
   non-zero, so the database stays on the previous version instead of half of
   the next one.

Other flags:

```bash
pnpm db:migrate --dry-run    # list what would be applied, send nothing
pnpm db:migrate --no-shim    # refuse a database that has no `auth` schema
```

Every migration references `auth.users`, because progress belongs to a learner.
Supabase provides that schema. On a plain Postgres — a scratch cluster, a CI
service container — the runner applies `scripts/db/supabase-shim.sql` first and
says so: a database with a stand-in `auth` schema is usable, but it is not
Supabase.

## Applying it to the codebase

Three places list the migrations, and `lib/build/migrations.test.ts` fails the
build when they disagree:

- the numbered files on disk (the definition, read by `lib/build/migration-list.ts`);
- `scripts/run-all-migrations.sql` (the psql path, `\i` only);
- `scripts/db/schema-check.ts` (the CI harness);
- and `scripts/db/migrate.ts`, which reads the same module as the test.

A migration missing from any of them is drift, and drift here is invisible to
`tsc` — this is how `013_public_content_rls.sql` shipped without ever being
listed, producing a database where signed-out readers could not open a unit.

## Checking a database

`pnpm test:db` builds a scratch database from the migrations and asserts 114
things about it: every required table exists, every public table has row-level
security *and* a policy, content is readable by `anon`, writes to content are
`service_role` only, learner rows are invisible to other learners, the
`atlas_evidence` merge keeps the newest record, and every column the code names
in a query exists.

```bash
pnpm test:db
DAO_TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres pnpm test:db
```

It runs in CI against `postgres:16`. It creates (and drops) its own scratch
database, so pointing it at a real one is a mistake worth avoiding.

## The psql path, locally

`scripts/run-all-migrations.sql` is a list of `\i` includes; it works only in
`psql`, not in the Supabase SQL editor.

```bash
psql postgres://localhost/postgres -f scripts/run-all-migrations.sql
```

## Seeds, after the schema

```bash
psql "$DAO_DATABASE_URL" -f scripts/002_seed_initial_lessons.sql
psql "$DAO_DATABASE_URL" -f scripts/007_seed_initial_radicals.sql
pnpm vocab:build          # the 20k frequency order, into content/
```

Content is public read; writes are `service_role` only, which is what
`009_fix_lexicon_rls_for_seeding.sql` and `013_public_content_rls.sql` enforce.
