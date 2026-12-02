-- Milestone evidence, on the server.
--
-- The atlas has been local-first by design: `lib/atlas/evidence.ts` writes to
-- the browser, and S7's exit gate is that a learner who signs in keeps every
-- card and milestone when they open a second device. Until this table existed
-- the server had nowhere to put a milestone, so "carrying progress between
-- devices" carried nothing.
--
-- Shape, and why:
--
--  * One row per (user, milestone) rather than an append-only log. The browser
--    keeps the history and resolves it (`resolveEvidence`); the server holds the
--    resolved position, which is what a second device needs. An append-only
--    table would grow without a reader for it.
--  * `measured_at` is the learner's clock when the evidence was earned, not the
--    row's insertion time. Two devices that have both been offline must merge on
--    when the work happened; otherwise the last device to sync would overwrite
--    a week of progress with an older record.
--  * The upsert guard (`WHERE excluded.measured_at > atlas_evidence.measured_at`)
--    is the conflict rule in the plan — max evidence, never last-write-wins —
--    enforced by the database rather than by whichever client runs the merge.
--
-- Idempotent: safe to run more than once.

CREATE TABLE IF NOT EXISTS public.atlas_evidence (
  user_id       UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  milestone_id  TEXT NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('passed', 'failed')),
  source        TEXT NOT NULL,
  measurement   TEXT NOT NULL,
  measured_at   TIMESTAMPTZ NOT NULL,
  recorded_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, milestone_id)
);

CREATE INDEX IF NOT EXISTS atlas_evidence_user_measured_idx
  ON public.atlas_evidence (user_id, measured_at DESC);

ALTER TABLE public.atlas_evidence ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "atlas_evidence_select_own" ON public.atlas_evidence;
DROP POLICY IF EXISTS "atlas_evidence_insert_own" ON public.atlas_evidence;
DROP POLICY IF EXISTS "atlas_evidence_update_own" ON public.atlas_evidence;
DROP POLICY IF EXISTS "atlas_evidence_delete_own" ON public.atlas_evidence;

CREATE POLICY "atlas_evidence_select_own" ON public.atlas_evidence
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "atlas_evidence_insert_own" ON public.atlas_evidence
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "atlas_evidence_update_own" ON public.atlas_evidence
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "atlas_evidence_delete_own" ON public.atlas_evidence
  FOR DELETE USING (auth.uid() = user_id);

-- A learner may delete what this table holds about them: `/settings` promises
-- export and deletion, and a table the promise cannot reach is a broken promise.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.atlas_evidence TO authenticated;

-- ---------------------------------------------------------------------------
-- The merge rule, in the database
-- ---------------------------------------------------------------------------
--
-- "Max evidence, never last-write-wins." The rule has to live here rather than in
-- `POST /api/sync`, because a handler-level guard only constrains that handler:
-- PostgREST's plain upsert, the SQL editor, and any future route would all still
-- be able to overwrite newer work, and the client whose answer mattered is the
-- one that has already gone to sleep.
--
-- Returning NULL from a BEFORE UPDATE aborts that row's change without raising,
-- so a stale push is a successful no-op. That is the behaviour a second device
-- needs after a week offline: it uploads, nothing regresses, and it learns the
-- newer state on the next pull.

CREATE OR REPLACE FUNCTION public.atlas_evidence_keep_newest()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.measured_at < OLD.measured_at THEN
    RETURN NULL;
  END IF;
  NEW.recorded_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS atlas_evidence_keep_newest ON public.atlas_evidence;
CREATE TRIGGER atlas_evidence_keep_newest
  BEFORE UPDATE ON public.atlas_evidence
  FOR EACH ROW EXECUTE FUNCTION public.atlas_evidence_keep_newest();

-- The same rule for review cards: a card's scheduling state belongs to the most
-- recent answer, and `last_review` is when that answer happened. A device that
-- has not seen a card for a week must not rewind it to a longer interval or,
-- worse, forget that it lapsed.
CREATE OR REPLACE FUNCTION public.hsk_item_progress_keep_newest()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.last_review IS NOT NULL
     AND (NEW.last_review IS NULL OR NEW.last_review < OLD.last_review) THEN
    RETURN NULL;
  END IF;
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS hsk_item_progress_keep_newest ON public.hsk_item_progress;
CREATE TRIGGER hsk_item_progress_keep_newest
  BEFORE UPDATE ON public.hsk_item_progress
  FOR EACH ROW EXECUTE FUNCTION public.hsk_item_progress_keep_newest();
