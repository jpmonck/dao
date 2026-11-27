-- Fix RLS policies for lexicon seeding
-- Allows service role and authenticated users to insert vocabulary

-- Chinese Lexicon - Add INSERT policy
ALTER TABLE public.chinese_lexicon ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "lexicon_insert_service_role" ON public.chinese_lexicon;
CREATE POLICY "lexicon_insert_service_role" ON public.chinese_lexicon 
  FOR INSERT WITH CHECK (auth.role() = 'service_role' OR auth.uid() IS NOT NULL);

-- Character Decomposition - Add INSERT policy
ALTER TABLE public.character_decomposition ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "character_decomp_insert_service_role" ON public.character_decomposition;
CREATE POLICY "character_decomp_insert_service_role" ON public.character_decomposition 
  FOR INSERT WITH CHECK (auth.role() = 'service_role' OR auth.uid() IS NOT NULL);

-- Grammar Patterns - Add INSERT policy
ALTER TABLE public.grammar_patterns ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "grammar_patterns_insert_service_role" ON public.grammar_patterns;
CREATE POLICY "grammar_patterns_insert_service_role" ON public.grammar_patterns 
  FOR INSERT WITH CHECK (auth.role() = 'service_role' OR auth.uid() IS NOT NULL);

-- Word Relationships - Add INSERT policy
ALTER TABLE public.word_relationships ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "word_relationships_insert_service_role" ON public.word_relationships;
CREATE POLICY "word_relationships_insert_service_role" ON public.word_relationships 
  FOR INSERT WITH CHECK (auth.role() = 'service_role' OR auth.uid() IS NOT NULL);

-- Pronunciation Patterns - Add INSERT policy
ALTER TABLE public.pronunciation_patterns ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "pronunciation_patterns_insert_service_role" ON public.pronunciation_patterns;
CREATE POLICY "pronunciation_patterns_insert_service_role" ON public.pronunciation_patterns 
  FOR INSERT WITH CHECK (auth.role() = 'service_role' OR auth.uid() IS NOT NULL);

-- Characters - Add INSERT policy
ALTER TABLE public.characters ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "characters_insert_service_role" ON public.characters;
CREATE POLICY "characters_insert_service_role" ON public.characters 
  FOR INSERT WITH CHECK (auth.role() = 'service_role' OR auth.uid() IS NOT NULL);

-- Character Definitions - Add INSERT policy
ALTER TABLE public.character_definitions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "character_definitions_insert_service_role" ON public.character_definitions;
CREATE POLICY "character_definitions_insert_service_role" ON public.character_definitions 
  FOR INSERT WITH CHECK (auth.role() = 'service_role' OR auth.uid() IS NOT NULL);

-- Character Components - Add INSERT policy
ALTER TABLE public.character_components ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "character_components_insert_service_role" ON public.character_components;
CREATE POLICY "character_components_insert_service_role" ON public.character_components 
  FOR INSERT WITH CHECK (auth.role() = 'service_role' OR auth.uid() IS NOT NULL);

