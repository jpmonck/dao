-- The practice log, on the server.
--
-- `lib/drills/local-log.ts` is the record of what a learner has actually done:
-- one row per answered item. It is what `weakTones` reads to aim tomorrow's
-- tones, what `measureMilestones` reads to resolve most atlas milestones, and
-- what `speaking.survival` counts. Until this table existed none of it left the
-- browser, so a device switch reset every one of those to zero — the milestones
-- came back (014), the deck came back (see `/api/sync`), but the work that
-- earned them did not.
--
-- Shape, and why:
--
--  * Append-only, with a fingerprint primary key. Unlike evidence there is no
--    newest-wins rule to enforce, because there is nothing to overwrite: an
--    answer is a fact that happened. Syncing is therefore a set union, which is
--    the one merge that cannot lose work by being run twice, out of order, or
--    from two devices at once.
--  * `fingerprint` is derived from the row's own content by
--    `attemptFingerprint()` in `lib/sync/merge.ts` — time, kind, verdict and
--    item — so the same answer pushed from two devices collapses to one row and
--    `ON CONFLICT DO NOTHING` is a no-op rather than an overwrite.
--  * The optional fields that distinguish drills (`tones`, `rank`, `characters`,
--    `elapsedMs`, …) live in `payload` rather than a column each. There are
--    already eighteen of them and every new drill adds one; a table that needs a
--    migration per drill would drift from the browser's parser, and the parser is
--    what validates the row on the way back in.
--  * `at` is the learner's clock, not the insert time, for the same reason as
--    `atlas_evidence.measured_at`: two offline devices must be able to union.
--
-- Idempotent: safe to run more than once.

CREATE TABLE IF NOT EXISTS public.practice_attempts (
  user_id      UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  fingerprint  TEXT NOT NULL,
  at           TIMESTAMPTZ NOT NULL,
  kind         TEXT NOT NULL,
  band         INTEGER NOT NULL CHECK (band BETWEEN 1 AND 7),
  correct      BOOLEAN NOT NULL,
  payload      JSONB NOT NULL DEFAULT '{}'::jsonb,
  recorded_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, fingerprint)
);

-- The pull is "this account's newest attempts", and the prune below is "the
-- oldest end", so both directions want the same index.
CREATE INDEX IF NOT EXISTS practice_attempts_user_at_idx
  ON public.practice_attempts (user_id, at DESC);

ALTER TABLE public.practice_attempts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "practice_attempts_select_own" ON public.practice_attempts;
DROP POLICY IF EXISTS "practice_attempts_insert_own" ON public.practice_attempts;
DROP POLICY IF EXISTS "practice_attempts_update_own" ON public.practice_attempts;
DROP POLICY IF EXISTS "practice_attempts_delete_own" ON public.practice_attempts;

CREATE POLICY "practice_attempts_select_own" ON public.practice_attempts
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "practice_attempts_insert_own" ON public.practice_attempts
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "practice_attempts_update_own" ON public.practice_attempts
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "practice_attempts_delete_own" ON public.practice_attempts
  FOR DELETE USING (auth.uid() = user_id);

-- `/settings` promises export and deletion, and the account-deletion trigger in
-- 015 relies on the cascade above. A table the promise cannot reach is a broken
-- promise.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.practice_attempts TO authenticated;

-- ---------------------------------------------------------------------------
-- Why this table is deliberately never updated
-- ---------------------------------------------------------------------------
--
-- There is no `keep_newest` trigger here, and the absence is the design. A row
-- is one answered question: it has no later version to be rewound to. The route
-- inserts with `ON CONFLICT DO NOTHING`, so a replayed push from a device that
-- has been offline for a week adds whatever it missed and changes nothing that
-- already landed.
--
-- The bound is a prune rather than a cap on insert: the browser keeps 500 rows
-- (`MAX_ENTRIES`), so anything beyond a few multiples of that can never be read
-- by any surface. The route removes the oldest end after a successful push, and
-- only once there is something to remove.
