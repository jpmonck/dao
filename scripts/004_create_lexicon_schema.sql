-- Chinese Lexicon Database Schema
-- Comprehensive vocabulary system with character decomposition

-- Core vocabulary table
CREATE TABLE IF NOT EXISTS public.chinese_lexicon (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  simplified VARCHAR(20) NOT NULL,
  traditional VARCHAR(20),
  pinyin VARCHAR(50) NOT NULL,
  pinyin_tones VARCHAR(50), -- with tone marks
  english_definitions TEXT[], -- Array of definitions
  hsk_level INTEGER, -- 1-9+ for beyond HSK
  frequency_rank INTEGER, -- Based on modern corpus
  word_type VARCHAR(20), -- noun, verb, adjective, etc.
  radical VARCHAR(5),
  stroke_count INTEGER,
  components TEXT[], -- Character components
  example_sentences JSONB, -- [{sentence: "", pinyin: "", translation: ""}]
  related_words UUID[], -- Synonyms, antonyms, related terms
  cultural_notes TEXT,
  tier INTEGER, -- 1=survival, 2=fluency, 3=mastery
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  
  -- Indexes
  CONSTRAINT unique_simplified_pinyin UNIQUE(simplified, pinyin)
);

-- Character decomposition table
CREATE TABLE IF NOT EXISTS public.character_decomposition (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  character VARCHAR(5) NOT NULL UNIQUE,
  radical VARCHAR(5),
  phonetic_component VARCHAR(5),
  semantic_hint TEXT,
  pronunciation_hint TEXT,
  stroke_order INTEGER[], -- Array of stroke numbers
  stroke_count INTEGER,
  etymology TEXT,
  historical_evolution TEXT[],
  mnemonic_devices TEXT[],
  visual_components JSONB, -- {radical: "", phonetic: "", meaning: ""}
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Grammar patterns table
CREATE TABLE IF NOT EXISTS public.grammar_patterns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pattern_structure TEXT NOT NULL, -- "虽然...但是..."
  explanation TEXT,
  difficulty_level INTEGER, -- HSK level
  example_dialogs JSONB, -- [{dialog: "", pinyin: "", translation: ""}]
  common_mistakes TEXT[],
  formal_informal VARCHAR(10), -- formal/casual/both
  usage_context TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Vocabulary learning progress
CREATE TABLE IF NOT EXISTS public.vocabulary_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  word_id UUID NOT NULL REFERENCES public.chinese_lexicon(id) ON DELETE CASCADE,
  mastery_level INTEGER DEFAULT 0, -- 0-100
  times_seen INTEGER DEFAULT 0,
  times_correct INTEGER DEFAULT 0,
  last_reviewed TIMESTAMPTZ,
  next_review TIMESTAMPTZ, -- Spaced repetition
  difficulty_rating INTEGER, -- User-rated difficulty 1-5
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, word_id)
);

-- Word relationships (synonyms, antonyms, related)
CREATE TABLE IF NOT EXISTS public.word_relationships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  word_id UUID NOT NULL REFERENCES public.chinese_lexicon(id) ON DELETE CASCADE,
  related_word_id UUID NOT NULL REFERENCES public.chinese_lexicon(id) ON DELETE CASCADE,
  relationship_type VARCHAR(20), -- synonym, antonym, related, component, phonetic
  strength FLOAT DEFAULT 1.0, -- Relationship strength
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(word_id, related_word_id, relationship_type)
);

-- Pronunciation patterns
CREATE TABLE IF NOT EXISTS public.pronunciation_patterns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phonetic_component VARCHAR(5) NOT NULL,
  common_readings TEXT[], -- Array of common pronunciations
  tone_patterns TEXT[], -- Common tone combinations
  example_characters TEXT[], -- Characters using this phonetic
  reliability_score FLOAT, -- How reliable is this phonetic component
  exceptions TEXT[], -- Characters that don't follow the pattern
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_lexicon_hsk_level ON public.chinese_lexicon(hsk_level);
CREATE INDEX IF NOT EXISTS idx_lexicon_frequency ON public.chinese_lexicon(frequency_rank);
CREATE INDEX IF NOT EXISTS idx_lexicon_tier ON public.chinese_lexicon(tier);
CREATE INDEX IF NOT EXISTS idx_lexicon_simplified ON public.chinese_lexicon(simplified);
CREATE INDEX IF NOT EXISTS idx_character_decomp_radical ON public.character_decomposition(radical);
CREATE INDEX IF NOT EXISTS idx_vocab_progress_user ON public.vocabulary_progress(user_id);
CREATE INDEX IF NOT EXISTS idx_vocab_progress_next_review ON public.vocabulary_progress(next_review);
CREATE INDEX IF NOT EXISTS idx_word_relationships_word ON public.word_relationships(word_id);

-- RLS Policies
ALTER TABLE public.chinese_lexicon ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "lexicon_select_authenticated" ON public.chinese_lexicon;
DROP POLICY IF EXISTS "lexicon_insert_service_role" ON public.chinese_lexicon;
CREATE POLICY "lexicon_select_authenticated" ON public.chinese_lexicon 
  FOR SELECT USING (auth.uid() IS NOT NULL);
-- Allow service role to insert (for seeding scripts)
CREATE POLICY "lexicon_insert_service_role" ON public.chinese_lexicon 
  FOR INSERT WITH CHECK (auth.role() = 'service_role' OR auth.uid() IS NOT NULL);

ALTER TABLE public.character_decomposition ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "character_decomp_select_authenticated" ON public.character_decomposition;
CREATE POLICY "character_decomp_select_authenticated" ON public.character_decomposition 
  FOR SELECT USING (auth.uid() IS NOT NULL);

ALTER TABLE public.grammar_patterns ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "grammar_patterns_select_authenticated" ON public.grammar_patterns;
CREATE POLICY "grammar_patterns_select_authenticated" ON public.grammar_patterns 
  FOR SELECT USING (auth.uid() IS NOT NULL);

ALTER TABLE public.vocabulary_progress ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "vocab_progress_select_own" ON public.vocabulary_progress;
DROP POLICY IF EXISTS "vocab_progress_insert_own" ON public.vocabulary_progress;
DROP POLICY IF EXISTS "vocab_progress_update_own" ON public.vocabulary_progress;
CREATE POLICY "vocab_progress_select_own" ON public.vocabulary_progress 
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "vocab_progress_insert_own" ON public.vocabulary_progress 
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "vocab_progress_update_own" ON public.vocabulary_progress 
  FOR UPDATE USING (auth.uid() = user_id);

ALTER TABLE public.word_relationships ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "word_relationships_select_authenticated" ON public.word_relationships;
CREATE POLICY "word_relationships_select_authenticated" ON public.word_relationships 
  FOR SELECT USING (auth.uid() IS NOT NULL);

ALTER TABLE public.pronunciation_patterns ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "pronunciation_patterns_select_authenticated" ON public.pronunciation_patterns;
CREATE POLICY "pronunciation_patterns_select_authenticated" ON public.pronunciation_patterns 
  FOR SELECT USING (auth.uid() IS NOT NULL);

