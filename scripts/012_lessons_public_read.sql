-- Lessons are public reading material
--
-- The product is free forever: every lesson, drill, and unit is readable
-- without an account. The original policy (`auth.uid() IS NOT NULL`) made the
-- lesson body readable only to signed-in users, which is a paywall-shaped gate
-- on content that costs nothing to share.
--
-- `user_progress` stays private: it is about a person, not about the material.
--
-- Idempotent: safe to run more than once.

ALTER TABLE public.lessons ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "lessons_select_authenticated" ON public.lessons;
DROP POLICY IF EXISTS "lessons_select_public" ON public.lessons;

CREATE POLICY "lessons_select_public" ON public.lessons FOR SELECT USING (true);

-- Writes still require an account, so nobody can rewrite the shared material.
DROP POLICY IF EXISTS "lessons_write_authenticated" ON public.lessons;
CREATE POLICY "lessons_write_authenticated" ON public.lessons
  FOR ALL USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
