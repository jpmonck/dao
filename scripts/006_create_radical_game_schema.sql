-- Radical Learning + Gamification Schema
-- Dual-track system: Radical foundations + RPG-style progression

-- Essential radicals table
CREATE TABLE IF NOT EXISTS public.learning_radicals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  radical VARCHAR(5) NOT NULL UNIQUE,
  meaning TEXT NOT NULL,
  story_mnemonic TEXT,
  position_variants JSONB, -- {left: "亻", top: "⺈", bottom: "⺮", etc}
  common_characters TEXT[], -- Characters that use this radical
  stroke_count INTEGER,
  difficulty_level INTEGER DEFAULT 1, -- 1-5
  unlocked_at_level INTEGER DEFAULT 1, -- Game level required
  radical_category VARCHAR(50), -- nature, body, action, etc
  pinyin VARCHAR(50),
  visual_description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- User radical progress tracking
CREATE TABLE IF NOT EXISTS public.user_radical_progress (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  radical_id UUID NOT NULL REFERENCES public.learning_radicals(id) ON DELETE CASCADE,
  mastery_level INTEGER DEFAULT 0 CHECK (mastery_level >= 0 AND mastery_level <= 100),
  times_practiced INTEGER DEFAULT 0,
  times_correct INTEGER DEFAULT 0,
  times_incorrect INTEGER DEFAULT 0,
  last_practiced TIMESTAMPTZ,
  strength_score DECIMAL(5,2) DEFAULT 0.0, -- Spaced repetition strength
  first_mastered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (user_id, radical_id)
);

-- Game progression tracking
CREATE TABLE IF NOT EXISTS public.user_game_progress (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  current_level INTEGER DEFAULT 1,
  total_xp INTEGER DEFAULT 0,
  daily_streak INTEGER DEFAULT 0,
  longest_streak INTEGER DEFAULT 0,
  last_active_date DATE,
  unlocked_features TEXT[] DEFAULT ARRAY[]::TEXT[],
  achievements JSONB DEFAULT '{}'::JSONB,
  level_up_history JSONB DEFAULT '[]'::JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- User achievements
CREATE TABLE IF NOT EXISTS public.user_achievements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  achievement_type VARCHAR(50) NOT NULL, -- daily_streak, radical_mastery, accuracy, etc
  achievement_tier VARCHAR(20) NOT NULL, -- bronze, silver, gold, platinum
  achievement_name VARCHAR(100) NOT NULL,
  achievement_description TEXT,
  unlocked_at TIMESTAMPTZ DEFAULT NOW(),
  progress_data JSONB, -- Additional data about the achievement
  UNIQUE(user_id, achievement_type, achievement_tier)
);

-- Practice sessions tracking
CREATE TABLE IF NOT EXISTS public.practice_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session_type VARCHAR(50) NOT NULL, -- radical_recognition, character_building, writing, etc
  radicals_practiced UUID[] DEFAULT ARRAY[]::UUID[],
  total_questions INTEGER DEFAULT 0,
  correct_answers INTEGER DEFAULT 0,
  xp_earned INTEGER DEFAULT 0,
  duration_seconds INTEGER,
  started_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

-- Daily challenges
CREATE TABLE IF NOT EXISTS public.daily_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  challenge_date DATE NOT NULL UNIQUE,
  challenge_type VARCHAR(50) NOT NULL, -- radical_mastery, streak_maintenance, etc
  challenge_description TEXT NOT NULL,
  target_value INTEGER NOT NULL,
  xp_reward INTEGER DEFAULT 100,
  unlocked_at_level INTEGER DEFAULT 1,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- User daily challenge progress
CREATE TABLE IF NOT EXISTS public.user_daily_challenges (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  challenge_id UUID NOT NULL REFERENCES public.daily_challenges(id) ON DELETE CASCADE,
  progress_value INTEGER DEFAULT 0,
  completed BOOLEAN DEFAULT false,
  completed_at TIMESTAMPTZ,
  xp_earned INTEGER DEFAULT 0,
  PRIMARY KEY (user_id, challenge_id)
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_radicals_difficulty ON public.learning_radicals(difficulty_level);
CREATE INDEX IF NOT EXISTS idx_radicals_unlock_level ON public.learning_radicals(unlocked_at_level);
CREATE INDEX IF NOT EXISTS idx_user_radical_progress_user ON public.user_radical_progress(user_id);
CREATE INDEX IF NOT EXISTS idx_user_radical_progress_mastery ON public.user_radical_progress(mastery_level);
CREATE INDEX IF NOT EXISTS idx_user_radical_progress_strength ON public.user_radical_progress(strength_score);
CREATE INDEX IF NOT EXISTS idx_user_game_progress_level ON public.user_game_progress(current_level);
CREATE INDEX IF NOT EXISTS idx_user_game_progress_xp ON public.user_game_progress(total_xp);
CREATE INDEX IF NOT EXISTS idx_user_achievements_user ON public.user_achievements(user_id);
CREATE INDEX IF NOT EXISTS idx_practice_sessions_user ON public.practice_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_practice_sessions_date ON public.practice_sessions(started_at);

-- RLS Policies
ALTER TABLE public.learning_radicals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "radicals_select_authenticated" ON public.learning_radicals;
CREATE POLICY "radicals_select_authenticated" ON public.learning_radicals 
  FOR SELECT USING (auth.uid() IS NOT NULL);

ALTER TABLE public.user_radical_progress ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "user_radical_progress_select_own" ON public.user_radical_progress;
DROP POLICY IF EXISTS "user_radical_progress_insert_own" ON public.user_radical_progress;
DROP POLICY IF EXISTS "user_radical_progress_update_own" ON public.user_radical_progress;
CREATE POLICY "user_radical_progress_select_own" ON public.user_radical_progress 
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "user_radical_progress_insert_own" ON public.user_radical_progress 
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "user_radical_progress_update_own" ON public.user_radical_progress 
  FOR UPDATE USING (auth.uid() = user_id);

ALTER TABLE public.user_game_progress ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "user_game_progress_select_own" ON public.user_game_progress;
DROP POLICY IF EXISTS "user_game_progress_insert_own" ON public.user_game_progress;
DROP POLICY IF EXISTS "user_game_progress_update_own" ON public.user_game_progress;
CREATE POLICY "user_game_progress_select_own" ON public.user_game_progress 
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "user_game_progress_insert_own" ON public.user_game_progress 
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "user_game_progress_update_own" ON public.user_game_progress 
  FOR UPDATE USING (auth.uid() = user_id);

ALTER TABLE public.user_achievements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "user_achievements_select_own" ON public.user_achievements;
DROP POLICY IF EXISTS "user_achievements_insert_own" ON public.user_achievements;
CREATE POLICY "user_achievements_select_own" ON public.user_achievements 
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "user_achievements_insert_own" ON public.user_achievements 
  FOR INSERT WITH CHECK (auth.uid() = user_id);

ALTER TABLE public.practice_sessions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "practice_sessions_select_own" ON public.practice_sessions;
DROP POLICY IF EXISTS "practice_sessions_insert_own" ON public.practice_sessions;
CREATE POLICY "practice_sessions_select_own" ON public.practice_sessions 
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "practice_sessions_insert_own" ON public.practice_sessions 
  FOR INSERT WITH CHECK (auth.uid() = user_id);

ALTER TABLE public.daily_challenges ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "daily_challenges_select_authenticated" ON public.daily_challenges;
CREATE POLICY "daily_challenges_select_authenticated" ON public.daily_challenges 
  FOR SELECT USING (auth.uid() IS NOT NULL);

ALTER TABLE public.user_daily_challenges ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "user_daily_challenges_select_own" ON public.user_daily_challenges;
DROP POLICY IF EXISTS "user_daily_challenges_insert_own" ON public.user_daily_challenges;
DROP POLICY IF EXISTS "user_daily_challenges_update_own" ON public.user_daily_challenges;
CREATE POLICY "user_daily_challenges_select_own" ON public.user_daily_challenges 
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "user_daily_challenges_insert_own" ON public.user_daily_challenges 
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "user_daily_challenges_update_own" ON public.user_daily_challenges 
  FOR UPDATE USING (auth.uid() = user_id);

-- Function to update user_game_progress.updated_at
CREATE OR REPLACE FUNCTION update_user_game_progress_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_user_game_progress_timestamp
  BEFORE UPDATE ON public.user_game_progress
  FOR EACH ROW
  EXECUTE FUNCTION update_user_game_progress_updated_at();

-- Function to update user_radical_progress.updated_at
CREATE OR REPLACE FUNCTION update_user_radical_progress_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_user_radical_progress_timestamp
  BEFORE UPDATE ON public.user_radical_progress
  FOR EACH ROW
  EXECUTE FUNCTION update_user_radical_progress_updated_at();

