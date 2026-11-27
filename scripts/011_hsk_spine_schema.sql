-- HSK spine: content mirror + learner state
--
-- Content tables are a read-only mirror of content/generated/*.json and are
-- populated by scripts/sync-spine.ts. Learner tables hold per-user scheduling
-- and lesson telemetry.
--
-- Idempotent: safe to run more than once.

-- ---------------------------------------------------------------------------
-- Content: official syllabus packs (read-only to clients)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.hsk_words (
  id             TEXT PRIMARY KEY,
  hanzi          TEXT NOT NULL,
  sense          INTEGER NOT NULL DEFAULT 1,
  pinyin         TEXT NOT NULL,
  pinyin_numeric TEXT NOT NULL,
  tones          INTEGER[] NOT NULL DEFAULT '{}',
  band           INTEGER NOT NULL,
  bands          INTEGER[] NOT NULL DEFAULT '{}',
  pos            TEXT[] NOT NULL DEFAULT '{}',
  meanings       TEXT[] NOT NULL DEFAULT '{}',
  review_flags   TEXT[] NOT NULL DEFAULT '{}',
  radical        TEXT,
  frequency      INTEGER,
  chars          TEXT[] NOT NULL DEFAULT '{}',
  unit_id        TEXT NOT NULL,
  audio_key      TEXT NOT NULL,
  sources        TEXT[] NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS hsk_words_band_idx ON public.hsk_words (band);
CREATE INDEX IF NOT EXISTS hsk_words_hanzi_idx ON public.hsk_words (hanzi);

CREATE TABLE IF NOT EXISTS public.hsk_characters (
  id        TEXT PRIMARY KEY,
  hanzi     TEXT NOT NULL,
  pinyin    TEXT NOT NULL,
  tones     INTEGER[] NOT NULL DEFAULT '{}',
  radical   TEXT,
  strokes   INTEGER,
  band      INTEGER NOT NULL,
  writing   BOOLEAN NOT NULL DEFAULT FALSE,
  words     TEXT[] NOT NULL DEFAULT '{}',
  audio_key TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS hsk_characters_band_idx ON public.hsk_characters (band);

CREATE TABLE IF NOT EXISTS public.hsk_grammar_points (
  id               TEXT PRIMARY KEY,
  band             INTEGER NOT NULL,
  sort_order       INTEGER NOT NULL,
  category         TEXT NOT NULL,
  category_english TEXT NOT NULL,
  subcategory      TEXT,
  detail           TEXT,
  title            TEXT NOT NULL,
  title_english    TEXT,
  pattern          TEXT,
  explanation      TEXT,
  explanation_source TEXT NOT NULL DEFAULT 'none',
  examples         JSONB NOT NULL DEFAULT '[]'::jsonb,
  audio_key        TEXT NOT NULL,
  sources          TEXT[] NOT NULL DEFAULT '{}'
);

-- Additive upgrade for databases created before the English enrichment landed.
ALTER TABLE public.hsk_grammar_points ADD COLUMN IF NOT EXISTS title_english TEXT;
ALTER TABLE public.hsk_grammar_points ADD COLUMN IF NOT EXISTS explanation_source TEXT NOT NULL DEFAULT 'none';
ALTER TABLE public.hsk_grammar_points ADD COLUMN IF NOT EXISTS sources TEXT[] NOT NULL DEFAULT '{}';

CREATE INDEX IF NOT EXISTS hsk_grammar_points_band_idx ON public.hsk_grammar_points (band);

CREATE TABLE IF NOT EXISTS public.hsk_tasks (
  id        TEXT PRIMARY KEY,
  band      INTEGER NOT NULL,
  task_type TEXT NOT NULL,
  task_text TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.hsk_topics (
  id        TEXT PRIMARY KEY,
  band      INTEGER NOT NULL,
  topic     TEXT NOT NULL,
  subtopic  TEXT NOT NULL,
  items     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.hsk_units (
  id             TEXT PRIMARY KEY,
  band           INTEGER NOT NULL,
  unit_index     INTEGER NOT NULL,
  title          TEXT NOT NULL,
  subtitle       TEXT NOT NULL,
  scenario       TEXT NOT NULL,
  can_do         TEXT[] NOT NULL DEFAULT '{}',
  topic_ids      TEXT[] NOT NULL DEFAULT '{}',
  target_minutes INTEGER NOT NULL,
  review_status  TEXT NOT NULL DEFAULT 'auto'
);

CREATE TABLE IF NOT EXISTS public.hsk_unit_words (
  unit_id  TEXT NOT NULL REFERENCES public.hsk_units (id) ON DELETE CASCADE,
  word_id  TEXT NOT NULL REFERENCES public.hsk_words (id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (unit_id, word_id)
);

CREATE INDEX IF NOT EXISTS hsk_unit_words_unit_idx ON public.hsk_unit_words (unit_id);
CREATE INDEX IF NOT EXISTS hsk_unit_words_word_idx ON public.hsk_unit_words (word_id);

CREATE TABLE IF NOT EXISTS public.hsk_unit_grammar (
  unit_id    TEXT NOT NULL REFERENCES public.hsk_units (id) ON DELETE CASCADE,
  grammar_id TEXT NOT NULL REFERENCES public.hsk_grammar_points (id) ON DELETE CASCADE,
  position   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (unit_id, grammar_id)
);

CREATE INDEX IF NOT EXISTS hsk_unit_grammar_unit_idx ON public.hsk_unit_grammar (unit_id);
CREATE INDEX IF NOT EXISTS hsk_unit_grammar_grammar_idx ON public.hsk_unit_grammar (grammar_id);

-- One row per published pack build; the sync script skips when the newest
-- hash matches the packs on disk.
CREATE TABLE IF NOT EXISTS public.hsk_content_versions (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hash         TEXT NOT NULL UNIQUE,
  generated_at TIMESTAMPTZ NOT NULL,
  counts       JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Content RLS: authenticated readers only. There are deliberately no INSERT /
-- UPDATE / DELETE policies. scripts/sync-spine.ts writes with the service role
-- key, which bypasses RLS entirely.
ALTER TABLE public.hsk_words ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hsk_characters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hsk_grammar_points ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hsk_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hsk_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hsk_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hsk_unit_words ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hsk_unit_grammar ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hsk_content_versions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "hsk_words_select_authenticated" ON public.hsk_words;
DROP POLICY IF EXISTS "hsk_characters_select_authenticated" ON public.hsk_characters;
DROP POLICY IF EXISTS "hsk_grammar_points_select_authenticated" ON public.hsk_grammar_points;
DROP POLICY IF EXISTS "hsk_tasks_select_authenticated" ON public.hsk_tasks;
DROP POLICY IF EXISTS "hsk_topics_select_authenticated" ON public.hsk_topics;
DROP POLICY IF EXISTS "hsk_units_select_authenticated" ON public.hsk_units;
DROP POLICY IF EXISTS "hsk_unit_words_select_authenticated" ON public.hsk_unit_words;
DROP POLICY IF EXISTS "hsk_unit_grammar_select_authenticated" ON public.hsk_unit_grammar;
DROP POLICY IF EXISTS "hsk_content_versions_select_authenticated" ON public.hsk_content_versions;

CREATE POLICY "hsk_words_select_authenticated" ON public.hsk_words
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "hsk_characters_select_authenticated" ON public.hsk_characters
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "hsk_grammar_points_select_authenticated" ON public.hsk_grammar_points
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "hsk_tasks_select_authenticated" ON public.hsk_tasks
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "hsk_topics_select_authenticated" ON public.hsk_topics
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "hsk_units_select_authenticated" ON public.hsk_units
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "hsk_unit_words_select_authenticated" ON public.hsk_unit_words
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "hsk_unit_grammar_select_authenticated" ON public.hsk_unit_grammar
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "hsk_content_versions_select_authenticated" ON public.hsk_content_versions
  FOR SELECT USING (auth.uid() IS NOT NULL);

-- ---------------------------------------------------------------------------
-- Learner: per-item FSRS-style scheduling and lesson telemetry
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.hsk_item_progress (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  item_kind   TEXT NOT NULL,
  item_id     TEXT NOT NULL,
  stability   DOUBLE PRECISION NOT NULL DEFAULT 0,
  difficulty  DOUBLE PRECISION NOT NULL DEFAULT 0,
  reps        INTEGER NOT NULL DEFAULT 0,
  lapses      INTEGER NOT NULL DEFAULT 0,
  last_review TIMESTAMPTZ,
  due         TIMESTAMPTZ,
  state       TEXT NOT NULL DEFAULT 'new',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, item_kind, item_id)
);

CREATE INDEX IF NOT EXISTS hsk_item_progress_user_due_idx
  ON public.hsk_item_progress (user_id, due);

CREATE TABLE IF NOT EXISTS public.hsk_lesson_sessions (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  unit_id           TEXT NOT NULL,
  started_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at          TIMESTAMPTZ,
  duration_seconds  INTEGER,
  segments_completed INTEGER NOT NULL DEFAULT 0,
  payload           JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS hsk_lesson_sessions_user_started_idx
  ON public.hsk_lesson_sessions (user_id, started_at DESC);

ALTER TABLE public.hsk_item_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hsk_lesson_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "hsk_item_progress_select_own" ON public.hsk_item_progress;
DROP POLICY IF EXISTS "hsk_item_progress_insert_own" ON public.hsk_item_progress;
DROP POLICY IF EXISTS "hsk_item_progress_update_own" ON public.hsk_item_progress;
DROP POLICY IF EXISTS "hsk_item_progress_delete_own" ON public.hsk_item_progress;
DROP POLICY IF EXISTS "hsk_lesson_sessions_select_own" ON public.hsk_lesson_sessions;
DROP POLICY IF EXISTS "hsk_lesson_sessions_insert_own" ON public.hsk_lesson_sessions;
DROP POLICY IF EXISTS "hsk_lesson_sessions_update_own" ON public.hsk_lesson_sessions;
DROP POLICY IF EXISTS "hsk_lesson_sessions_delete_own" ON public.hsk_lesson_sessions;

CREATE POLICY "hsk_item_progress_select_own" ON public.hsk_item_progress
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "hsk_item_progress_insert_own" ON public.hsk_item_progress
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "hsk_item_progress_update_own" ON public.hsk_item_progress
  FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "hsk_item_progress_delete_own" ON public.hsk_item_progress
  FOR DELETE USING (auth.uid() = user_id);

CREATE POLICY "hsk_lesson_sessions_select_own" ON public.hsk_lesson_sessions
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "hsk_lesson_sessions_insert_own" ON public.hsk_lesson_sessions
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "hsk_lesson_sessions_update_own" ON public.hsk_lesson_sessions
  FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "hsk_lesson_sessions_delete_own" ON public.hsk_lesson_sessions
  FOR DELETE USING (auth.uid() = user_id);
