-- Fix RLS policies for user_game_progress and user_radical_progress
-- Ensure policies allow SELECT even when rows don't exist (for initial setup)

-- Fix user_game_progress RLS
ALTER TABLE public.user_game_progress ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_game_progress_select_own" ON public.user_game_progress;
CREATE POLICY "user_game_progress_select_own" ON public.user_game_progress 
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_game_progress_insert_own" ON public.user_game_progress;
CREATE POLICY "user_game_progress_insert_own" ON public.user_game_progress 
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_game_progress_update_own" ON public.user_game_progress;
CREATE POLICY "user_game_progress_update_own" ON public.user_game_progress 
  FOR UPDATE USING (auth.uid() = user_id);

-- Fix user_radical_progress RLS
ALTER TABLE public.user_radical_progress ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_radical_progress_select_own" ON public.user_radical_progress;
CREATE POLICY "user_radical_progress_select_own" ON public.user_radical_progress 
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_radical_progress_insert_own" ON public.user_radical_progress;
CREATE POLICY "user_radical_progress_insert_own" ON public.user_radical_progress 
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_radical_progress_update_own" ON public.user_radical_progress;
CREATE POLICY "user_radical_progress_update_own" ON public.user_radical_progress 
  FOR UPDATE USING (auth.uid() = user_id);

