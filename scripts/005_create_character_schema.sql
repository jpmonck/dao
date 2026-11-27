-- Comprehensive Character Database Schema
-- Supports 100,000+ Chinese characters

-- Master characters table
CREATE TABLE IF NOT EXISTS public.characters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  character VARCHAR(10) NOT NULL UNIQUE,
  unicode_hex VARCHAR(10) NOT NULL,
  unicode_dec INTEGER NOT NULL,
  unicode_name TEXT,
  category VARCHAR(10),
  kangxi_radical INTEGER,
  additional_radicals INTEGER[],
  stroke_count INTEGER,
  hsk_level INTEGER,
  frequency_rank INTEGER,
  variant_type VARCHAR(20), -- simplified/traditional/archaic/regional
  is_simplified BOOLEAN DEFAULT false,
  is_traditional BOOLEAN DEFAULT false,
  source VARCHAR(100), -- unicode/kangxi/modern/etc
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Character definitions (multiple definitions per character)
CREATE TABLE IF NOT EXISTS public.character_definitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  character_id UUID NOT NULL REFERENCES public.characters(id) ON DELETE CASCADE,
  definition TEXT NOT NULL,
  pinyin VARCHAR(50) NOT NULL,
  pinyin_tones VARCHAR(50),
  definition_language VARCHAR(10) DEFAULT 'en',
  source VARCHAR(100), -- ccdict/wiktionary/deepseek/etc
  is_primary BOOLEAN DEFAULT false,
  usage_frequency INTEGER, -- Relative frequency of this definition
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Character components and etymology
CREATE TABLE IF NOT EXISTS public.character_components (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  character_id UUID NOT NULL REFERENCES public.characters(id) ON DELETE CASCADE,
  component_character VARCHAR(10),
  component_type VARCHAR(20), -- radical, phonetic, semantic, enclosure
  position VARCHAR(10), -- left, right, top, bottom, enclosure, inside
  relationship_description TEXT,
  reliability_score FLOAT, -- How reliable is this component relationship
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Character usage examples
CREATE TABLE IF NOT EXISTS public.character_examples (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  character_id UUID NOT NULL REFERENCES public.characters(id) ON DELETE CASCADE,
  example_word VARCHAR(50),
  example_sentence TEXT,
  example_pinyin TEXT,
  example_translation TEXT,
  source VARCHAR(100),
  usage_context VARCHAR(50), -- literary/colloquial/formal/etc
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Character variants (simplified/traditional relationships)
CREATE TABLE IF NOT EXISTS public.character_variants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  character_id UUID NOT NULL REFERENCES public.characters(id) ON DELETE CASCADE,
  variant_character_id UUID NOT NULL REFERENCES public.characters(id) ON DELETE CASCADE,
  variant_type VARCHAR(20), -- simplified/traditional/regional/historical
  relationship_strength FLOAT DEFAULT 1.0, -- How closely related
  source VARCHAR(100),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(character_id, variant_character_id, variant_type)
);

-- Character etymology and historical evolution
CREATE TABLE IF NOT EXISTS public.character_etymology (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  character_id UUID NOT NULL REFERENCES public.characters(id) ON DELETE CASCADE,
  historical_form VARCHAR(10), -- Ancient form
  script_type VARCHAR(20), -- oracle_bone/seal/clerical/modern
  evolution_stage INTEGER, -- Order in evolution
  description TEXT,
  image_url TEXT, -- Link to historical form image
  source VARCHAR(100),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Character learning aids
CREATE TABLE IF NOT EXISTS public.character_learning_aids (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  character_id UUID NOT NULL REFERENCES public.characters(id) ON DELETE CASCADE,
  aid_type VARCHAR(20), -- mnemonic/visual/story/component
  content TEXT NOT NULL,
  visual_url TEXT, -- Image or animation URL
  effectiveness_rating FLOAT, -- User-rated effectiveness
  source VARCHAR(100), -- ai_generated/user_contributed/expert
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_characters_unicode_dec ON public.characters(unicode_dec);
CREATE INDEX IF NOT EXISTS idx_characters_hsk_level ON public.characters(hsk_level);
CREATE INDEX IF NOT EXISTS idx_characters_frequency ON public.characters(frequency_rank);
CREATE INDEX IF NOT EXISTS idx_characters_stroke_count ON public.characters(stroke_count);
CREATE INDEX IF NOT EXISTS idx_characters_radical ON public.characters(kangxi_radical);
CREATE INDEX IF NOT EXISTS idx_character_definitions_char ON public.character_definitions(character_id);
CREATE INDEX IF NOT EXISTS idx_character_components_char ON public.character_components(character_id);
CREATE INDEX IF NOT EXISTS idx_character_variants_char ON public.character_variants(character_id);

-- RLS Policies
ALTER TABLE public.characters ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "characters_select_authenticated" ON public.characters;
CREATE POLICY "characters_select_authenticated" ON public.characters 
  FOR SELECT USING (auth.uid() IS NOT NULL);

ALTER TABLE public.character_definitions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "character_definitions_select_authenticated" ON public.character_definitions;
CREATE POLICY "character_definitions_select_authenticated" ON public.character_definitions 
  FOR SELECT USING (auth.uid() IS NOT NULL);

ALTER TABLE public.character_components ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "character_components_select_authenticated" ON public.character_components;
CREATE POLICY "character_components_select_authenticated" ON public.character_components 
  FOR SELECT USING (auth.uid() IS NOT NULL);

ALTER TABLE public.character_examples ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "character_examples_select_authenticated" ON public.character_examples;
CREATE POLICY "character_examples_select_authenticated" ON public.character_examples 
  FOR SELECT USING (auth.uid() IS NOT NULL);

ALTER TABLE public.character_variants ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "character_variants_select_authenticated" ON public.character_variants;
CREATE POLICY "character_variants_select_authenticated" ON public.character_variants 
  FOR SELECT USING (auth.uid() IS NOT NULL);

ALTER TABLE public.character_etymology ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "character_etymology_select_authenticated" ON public.character_etymology;
CREATE POLICY "character_etymology_select_authenticated" ON public.character_etymology 
  FOR SELECT USING (auth.uid() IS NOT NULL);

ALTER TABLE public.character_learning_aids ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "character_learning_aids_select_authenticated" ON public.character_learning_aids;
CREATE POLICY "character_learning_aids_select_authenticated" ON public.character_learning_aids 
  FOR SELECT USING (auth.uid() IS NOT NULL);

