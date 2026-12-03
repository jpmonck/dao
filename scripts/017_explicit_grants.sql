-- Table privileges, stated rather than assumed.
--
-- Supabase grants `ALL` on every table in `public` to `anon` and `authenticated`
-- through default privileges, and relies on RLS to restrict rows. That is the
-- production database today, and it works — but it means a migration set is only
-- complete if it runs on a database that happens to have those defaults.
--
-- `scripts/db/migrate.ts` and the Supabase migration runner both execute as
-- `postgres`, and `postgres` has no such defaults: a table created that way gets
-- only the privileges Postgres gives to PUBLIC (`REFERENCES`, `TRIGGER`,
-- `TRUNCATE`), which is no data access at all. So rebuilding a deployment from
-- these files produced a database where every learner read failed with
-- `permission denied` while every policy was correct. The migration list was
-- complete; the privileges were never in it.
--
-- This file makes the grants part of the schema, and takes the opportunity to be
-- narrower than the ambient default rather than equal to it:
--
--  * Content is world-readable and writable only by the service role. Seeding
--    connects with the service key (`scripts/sync-spine.ts`,
--    `scripts/seed-dictionary.ts`), so no session needs INSERT.
--  * Learner tables are the authenticated user's alone. `anon` gets nothing: a
--    signed-out reader has no rows to see, and "no such table" is a better answer
--    to an anonymous write than a policy denial.
--  * Nothing gets `TRUNCATE` or `REFERENCES`. Neither is a thing PostgREST can do.
--
-- RLS is still the row filter. This is the layer beneath it, which is the layer
-- that was missing.
--
-- Idempotent: safe to run more than once.

-- ---------------------------------------------------------------------------
-- Content: readable by anyone, because the product is free forever
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  content_table TEXT;
  content_tables TEXT[] := ARRAY[
    'characters', 'character_components', 'character_decomposition',
    'character_definitions', 'character_etymology', 'character_examples',
    'character_learning_aids', 'character_variants',
    'chinese_lexicon', 'grammar_patterns', 'pronunciation_patterns',
    'word_relationships', 'learning_radicals',
    'curriculum_milestones', 'curriculum_modules', 'daily_challenges',
    'learning_objectives', 'lessons',
    'hsk_characters', 'hsk_content_versions', 'hsk_grammar_points',
    'hsk_tasks', 'hsk_topics', 'hsk_unit_grammar', 'hsk_unit_words',
    'hsk_units', 'hsk_words'
  ];
BEGIN
  FOREACH content_table IN ARRAY content_tables LOOP
    IF EXISTS (
      SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = content_table
    ) THEN
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon, authenticated', content_table);
      EXECUTE format('GRANT SELECT ON TABLE public.%I TO anon, authenticated', content_table);
      -- Seeding and content sync write as the service role, which bypasses both
      -- privileges and RLS. State it so the path does not depend on the key.
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO service_role', content_table);
    END IF;
  END LOOP;
END
$$;

-- ---------------------------------------------------------------------------
-- Learner state: the signed-in user's alone
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  learner_table TEXT;
  learner_tables TEXT[] := ARRAY[
    'profiles',
    'user_progress', 'user_learning_path', 'objective_completions',
    'vocabulary_progress', 'user_radical_progress', 'user_game_progress',
    'user_achievements', 'user_daily_challenges',
    'practice_sessions', 'conversation_sessions',
    'hsk_item_progress', 'hsk_lesson_sessions',
    'atlas_evidence', 'practice_attempts'
  ];
BEGIN
  FOREACH learner_table IN ARRAY learner_tables LOOP
    IF EXISTS (
      SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = learner_table
    ) THEN
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon', learner_table);
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM authenticated', learner_table);
      EXECUTE format(
        'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated',
        learner_table
      );
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO service_role', learner_table);
    END IF;
  END LOOP;
END
$$;

-- ---------------------------------------------------------------------------
-- The self-check
-- ---------------------------------------------------------------------------

-- A table in `public` that appears in neither list above keeps whatever the
-- database happened to give it, which is how this file came to be needed. The
-- lists are the definition of "the app may touch this", so an unclassified table
-- is a hole: either it is reachable and nobody said why, or it is unreachable and
-- the callers that need it fail at run time. Raise instead of guessing.
DO $$
DECLARE
  unclassified TEXT;
BEGIN
  SELECT string_agg(tablename, ', ' ORDER BY tablename) INTO unclassified
  FROM pg_tables
  WHERE schemaname = 'public'
    AND tablename NOT IN (
      'characters', 'character_components', 'character_decomposition',
      'character_definitions', 'character_etymology', 'character_examples',
      'character_learning_aids', 'character_variants',
      'chinese_lexicon', 'grammar_patterns', 'pronunciation_patterns',
      'word_relationships', 'learning_radicals',
      'curriculum_milestones', 'curriculum_modules', 'daily_challenges',
      'learning_objectives', 'lessons',
      'hsk_characters', 'hsk_content_versions', 'hsk_grammar_points',
      'hsk_tasks', 'hsk_topics', 'hsk_unit_grammar', 'hsk_unit_words',
      'hsk_units', 'hsk_words',
      'profiles',
      'user_progress', 'user_learning_path', 'objective_completions',
      'vocabulary_progress', 'user_radical_progress', 'user_game_progress',
      'user_achievements', 'user_daily_challenges',
      'practice_sessions', 'conversation_sessions',
      'hsk_item_progress', 'hsk_lesson_sessions',
      'atlas_evidence', 'practice_attempts'
    );

  IF unclassified IS NOT NULL THEN
    RAISE EXCEPTION
      'public tables with no stated privilege: %. Add each to the content or learner list in 017_explicit_grants.sql.',
      unclassified;
  END IF;
END
$$;
