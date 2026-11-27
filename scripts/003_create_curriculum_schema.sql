-- Extended Curriculum Schema
-- Supports comprehensive learning path from zero to fluency

-- Curriculum modules table
CREATE TABLE IF NOT EXISTS public.curriculum_modules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  module_type TEXT NOT NULL, -- foundations, daily-life, business, etc.
  name TEXT NOT NULL,
  description TEXT,
  level TEXT NOT NULL, -- absolute-beginner through expert
  order_index INTEGER NOT NULL,
  estimated_hours INTEGER,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Learning objectives table
CREATE TABLE IF NOT EXISTS public.learning_objectives (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  objective_id TEXT UNIQUE NOT NULL, -- e.g., 'obj-001'
  module_id UUID REFERENCES public.curriculum_modules(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT,
  level TEXT NOT NULL,
  skills JSONB, -- Array of skills
  prerequisites JSONB, -- Array of objective IDs
  estimated_hours INTEGER,
  order_index INTEGER NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- User learning path tracking
CREATE TABLE IF NOT EXISTS public.user_learning_path (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  current_level TEXT NOT NULL DEFAULT 'absolute-beginner',
  current_objective_id TEXT REFERENCES public.learning_objectives(objective_id),
  completed_objectives JSONB DEFAULT '[]'::jsonb, -- Array of completed objective IDs
  learning_goals JSONB, -- User's learning goals
  preferred_personality TEXT, -- Preferred agent personality
  total_hours_studied INTEGER DEFAULT 0,
  streak_days INTEGER DEFAULT 0,
  last_study_date TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(user_id)
);

-- Objective completion tracking
CREATE TABLE IF NOT EXISTS public.objective_completions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  objective_id TEXT NOT NULL REFERENCES public.learning_objectives(objective_id),
  completed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  score FLOAT, -- Overall score for this objective
  time_spent_minutes INTEGER,
  attempts INTEGER DEFAULT 1,
  notes TEXT,
  UNIQUE(user_id, objective_id)
);

-- Curriculum milestones
CREATE TABLE IF NOT EXISTS public.curriculum_milestones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  level TEXT NOT NULL,
  milestone_text TEXT NOT NULL,
  order_index INTEGER NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- RLS Policies
ALTER TABLE public.curriculum_modules ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "curriculum_modules_select_authenticated" ON public.curriculum_modules;
CREATE POLICY "curriculum_modules_select_authenticated" ON public.curriculum_modules 
  FOR SELECT USING (auth.uid() IS NOT NULL);

ALTER TABLE public.learning_objectives ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "learning_objectives_select_authenticated" ON public.learning_objectives;
CREATE POLICY "learning_objectives_select_authenticated" ON public.learning_objectives 
  FOR SELECT USING (auth.uid() IS NOT NULL);

ALTER TABLE public.user_learning_path ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "user_learning_path_select_own" ON public.user_learning_path;
DROP POLICY IF EXISTS "user_learning_path_insert_own" ON public.user_learning_path;
DROP POLICY IF EXISTS "user_learning_path_update_own" ON public.user_learning_path;
CREATE POLICY "user_learning_path_select_own" ON public.user_learning_path 
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "user_learning_path_insert_own" ON public.user_learning_path 
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "user_learning_path_update_own" ON public.user_learning_path 
  FOR UPDATE USING (auth.uid() = user_id);

ALTER TABLE public.objective_completions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "objective_completions_select_own" ON public.objective_completions;
DROP POLICY IF EXISTS "objective_completions_insert_own" ON public.objective_completions;
DROP POLICY IF EXISTS "objective_completions_update_own" ON public.objective_completions;
CREATE POLICY "objective_completions_select_own" ON public.objective_completions 
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "objective_completions_insert_own" ON public.objective_completions 
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "objective_completions_update_own" ON public.objective_completions 
  FOR UPDATE USING (auth.uid() = user_id);

ALTER TABLE public.curriculum_milestones ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "curriculum_milestones_select_authenticated" ON public.curriculum_milestones;
CREATE POLICY "curriculum_milestones_select_authenticated" ON public.curriculum_milestones 
  FOR SELECT USING (auth.uid() IS NOT NULL);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_learning_objectives_level ON public.learning_objectives(level);
CREATE INDEX IF NOT EXISTS idx_learning_objectives_module ON public.learning_objectives(module_id);
CREATE INDEX IF NOT EXISTS idx_objective_completions_user ON public.objective_completions(user_id);
CREATE INDEX IF NOT EXISTS idx_objective_completions_objective ON public.objective_completions(objective_id);

