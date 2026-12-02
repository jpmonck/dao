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

-- Writes belong to the service role alone.
--
-- This policy used to be `FOR ALL ... auth.uid() IS NOT NULL`, with a comment
-- claiming that stopped anyone rewriting the shared material. It did not: every
-- learner has a session, so every learner could rewrite or delete the whole
-- curriculum. No code writes lessons through the API — reads in
-- `app/(app)/lesson/[id]/page.tsx` and `app/(app)/dashboard/page.tsx` are the
-- only callers, and seeding is done with the service key — so this narrows
-- access to the only writer that exists. `pnpm test:db` asserts it.
DROP POLICY IF EXISTS "lessons_write_authenticated" ON public.lessons;
DROP POLICY IF EXISTS "lessons_write_service_role" ON public.lessons;
CREATE POLICY "lessons_write_service_role" ON public.lessons
  FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');
