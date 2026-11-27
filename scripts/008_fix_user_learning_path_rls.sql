-- Fix RLS policies for user_learning_path
-- Ensure policies are correctly set up

-- Drop existing policies
DROP POLICY IF EXISTS "user_learning_path_select_own" ON public.user_learning_path;
DROP POLICY IF EXISTS "user_learning_path_insert_own" ON public.user_learning_path;
DROP POLICY IF EXISTS "user_learning_path_update_own" ON public.user_learning_path;
DROP POLICY IF EXISTS "user_learning_path_delete_own" ON public.user_learning_path;

-- Recreate policies with explicit checks
CREATE POLICY "user_learning_path_select_own" ON public.user_learning_path 
  FOR SELECT 
  USING (auth.uid() = user_id);

CREATE POLICY "user_learning_path_insert_own" ON public.user_learning_path 
  FOR INSERT 
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "user_learning_path_update_own" ON public.user_learning_path 
  FOR UPDATE 
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "user_learning_path_delete_own" ON public.user_learning_path 
  FOR DELETE 
  USING (auth.uid() = user_id);

-- Verify RLS is enabled
ALTER TABLE public.user_learning_path ENABLE ROW LEVEL SECURITY;

