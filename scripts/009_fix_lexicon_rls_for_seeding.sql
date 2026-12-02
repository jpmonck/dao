-- Write access to curriculum content is the service role's alone.
--
-- This file used to grant INSERT on every content table to any caller with a
-- session: `WITH CHECK (auth.role() = 'service_role' OR auth.uid() IS NOT NULL)`.
-- Permissive policies are OR'd, so that arm meant any signed-in learner could
-- write Chinese characters into the shared curriculum — a privilege escalation
-- dressed as a seeding convenience. Nothing needed it: `scripts/seed-dictionary.ts`
-- and `scripts/sync-spine.ts` both connect with SUPABASE_SERVICE_ROLE_KEY, and
-- `scripts/seed-lexicon.ts` does not write at all.
--
-- INSERT stays granted, because seeding has to work. It is narrowed to the
-- service role, which is what `013_public_content_rls.sql` establishes for the
-- spine tables and what `pnpm test:db` now asserts for these.

ALTER TABLE public.chinese_lexicon ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "lexicon_insert_service_role" ON public.chinese_lexicon;
CREATE POLICY "lexicon_insert_service_role" ON public.chinese_lexicon
  FOR INSERT WITH CHECK (auth.role() = 'service_role');

ALTER TABLE public.character_decomposition ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "character_decomp_insert_service_role" ON public.character_decomposition;
CREATE POLICY "character_decomp_insert_service_role" ON public.character_decomposition
  FOR INSERT WITH CHECK (auth.role() = 'service_role');

ALTER TABLE public.grammar_patterns ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "grammar_patterns_insert_service_role" ON public.grammar_patterns;
CREATE POLICY "grammar_patterns_insert_service_role" ON public.grammar_patterns
  FOR INSERT WITH CHECK (auth.role() = 'service_role');

ALTER TABLE public.word_relationships ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "word_relationships_insert_service_role" ON public.word_relationships;
CREATE POLICY "word_relationships_insert_service_role" ON public.word_relationships
  FOR INSERT WITH CHECK (auth.role() = 'service_role');

ALTER TABLE public.pronunciation_patterns ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "pronunciation_patterns_insert_service_role" ON public.pronunciation_patterns;
CREATE POLICY "pronunciation_patterns_insert_service_role" ON public.pronunciation_patterns
  FOR INSERT WITH CHECK (auth.role() = 'service_role');

ALTER TABLE public.characters ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "characters_insert_service_role" ON public.characters;
CREATE POLICY "characters_insert_service_role" ON public.characters
  FOR INSERT WITH CHECK (auth.role() = 'service_role');

ALTER TABLE public.character_definitions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "character_definitions_insert_service_role" ON public.character_definitions;
CREATE POLICY "character_definitions_insert_service_role" ON public.character_definitions
  FOR INSERT WITH CHECK (auth.role() = 'service_role');

ALTER TABLE public.character_components ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "character_components_insert_service_role" ON public.character_components;
CREATE POLICY "character_components_insert_service_role" ON public.character_components
  FOR INSERT WITH CHECK (auth.role() = 'service_role');
