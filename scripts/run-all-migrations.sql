-- Run All Migrations
--
-- This is the one list of schema migrations, and `lib/build/migrations.test.ts`
-- fails when a numbered script exists that this file does not run — which is
-- how `013_public_content_rls.sql` came to be missing while content stayed
-- unreadable to signed-out readers. Apply it with:
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/run-all-migrations.sql
--
-- Every script is idempotent, so re-running is safe.
--
-- Seeds are not migrations and are not run here. They are data:
--   scripts/002_seed_initial_lessons.sql
--   scripts/007_seed_initial_radicals.sql

\i scripts/001_create_schema.sql
\i scripts/003_create_curriculum_schema.sql
\i scripts/004_create_lexicon_schema.sql
\i scripts/005_create_character_schema.sql
\i scripts/006_create_radical_game_schema.sql
\i scripts/008_fix_user_learning_path_rls.sql
\i scripts/009_fix_lexicon_rls_for_seeding.sql
\i scripts/010_fix_game_progress_rls.sql
\i scripts/011_hsk_spine_schema.sql
\i scripts/012_lessons_public_read.sql
\i scripts/013_public_content_rls.sql
\i scripts/014_atlas_evidence.sql
\i scripts/015_delete_own_account.sql
\i scripts/016_practice_log.sql
\i scripts/017_explicit_grants.sql
