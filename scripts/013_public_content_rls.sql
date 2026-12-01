-- Content is public to read, owned by the service role to write.
--
-- The product is free forever, and `AGENTS.md` puts the rule in the code:
-- a content route renders for an anonymous reader, and an account never
-- unlocks material. The database disagreed. The first schema gave every
-- content table `FOR SELECT USING (auth.uid() IS NOT NULL)`, so an anonymous
-- request — and therefore every API route and every crawler — read nothing.
-- The second schema gave every authenticated user INSERT, which is the
-- opposite mistake: 5,000 free accounts are 5,000 editors of the curriculum.
--
-- This file fixes both directions for the material, and leaves every table
-- whose subject is one person exactly as it is:
--
--   * SELECT  -> true            (anyone, signed in or not)
--   * INSERT/UPDATE/DELETE -> service_role only (the seeding scripts)
--
-- Content is authored on disk and pushed by `scripts/sync-spine.ts`, which
-- authenticates with SUPABASE_SERVICE_ROLE_KEY. The scripts no longer accept
-- the anon key for writing, so the policy and the tooling agree.
--
-- Idempotent: drops the write policies it can see in `pg_policies`, then
-- recreates the two it owns. Tables that are not present are skipped, so this
-- is safe on a database that only has some of the migrations.
--
-- Apply once in the Supabase SQL editor, or with `supabase db push`.

DO $$
DECLARE
  content_tables text[] := ARRAY[
    -- HSK spine (011)
    'hsk_words', 'hsk_characters', 'hsk_grammar_points', 'hsk_tasks',
    'hsk_topics', 'hsk_units', 'hsk_unit_words', 'hsk_unit_grammar',
    'hsk_content_versions',
    -- Radical game (006)
    'learning_radicals', 'daily_challenges',
    -- Characters (005)
    'characters', 'character_definitions', 'character_components',
    'character_examples', 'character_variants', 'character_etymology',
    'character_learning_aids',
    -- Lexicon (004)
    'chinese_lexicon', 'character_decomposition', 'grammar_patterns',
    'word_relationships', 'pronunciation_patterns',
    -- Curriculum (003)
    'curriculum_modules', 'learning_objectives', 'curriculum_milestones',
    -- Lessons (001 / 012)
    'lessons'
  ];
  t text;
  policy record;
BEGIN
  FOREACH t IN ARRAY content_tables
  LOOP
    CONTINUE WHEN to_regclass('public.' || t) IS NULL;

    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);

    -- Remove every existing write policy. Their names differ between the
    -- original schemas and the "fix" migrations, and a policy that survives
    -- this block is the hole it exists to close.
    FOR policy IN
      SELECT pol.polname AS name
      FROM pg_policy pol
      JOIN pg_class rel ON rel.oid = pol.polrelid
      JOIN pg_namespace ns ON ns.oid = rel.relnamespace
      WHERE ns.nspname = 'public'
        AND rel.relname = t
        AND pol.polcmd IN ('a', 'w', 'd')  -- ALL, INSERT, UPDATE, DELETE
    LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', policy.name, t);
    END LOOP;

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_select_public', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT USING (true)',
      t || '_select_public', t
    );

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_write_service_role', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL USING (auth.role() = %L) WITH CHECK (auth.role() = %L)',
      t || '_write_service_role', t, 'service_role', 'service_role'
    );
  END LOOP;
END
$$;
