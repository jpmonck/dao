import "server-only";

import type {
  GrammarPoint,
  HskBand,
  SpineManifest,
  Unit,
  Word,
} from "@/content/schema";
import { createClient } from "@/lib/supabase/server";

/**
 * Typed, server-only read helpers for the HSK spine mirrored in Postgres by
 * scripts/sync-spine.ts (schema: scripts/011_hsk_spine_schema.sql).
 *
 * When to use which loader:
 *   - `lib/content/load.ts` reads content/generated/*.json synchronously from
 *     disk. Use it for builds, local development, tests, and anything that must
 *     not do I/O per request.
 *   - `lib/content/db.ts` reads the same shapes from Supabase. Use it in
 *     production (especially multi-instance deployments) when content must be
 *     shared across processes without shipping JSON, or when rows may change
 *     independently of a deploy.
 *
 * Reads go through the request-scoped server client, so content RLS
 * (`auth.uid() IS NOT NULL`) sees the caller's session. If the Supabase env
 * vars are absent — or the client cannot be constructed outside a request
 * scope — helpers return empty results (`[]` / `null`) instead of throwing.
 */

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

interface WordRow {
  id: string;
  hanzi: string;
  sense: number;
  pinyin: string;
  pinyin_numeric: string;
  tones: number[];
  band: number;
  bands: number[];
  pos: string[];
  meanings: string[];
  review_flags: string[];
  radical: string | null;
  frequency: number | null;
  chars: string[];
  unit_id: string;
  audio_key: string;
  sources: string[];
}

interface GrammarRow {
  id: string;
  band: number;
  sort_order: number;
  category: string;
  category_english: string;
  subcategory: string | null;
  detail: string | null;
  title: string;
  title_english: string | null;
  pattern: string | null;
  explanation: string | null;
  explanation_source: GrammarPoint["explanationSource"];
  examples: GrammarPoint["examples"];
  audio_key: string;
  sources: string[];
}

interface UnitRow {
  id: string;
  band: number;
  unit_index: number;
  title: string;
  subtitle: string;
  scenario: string;
  can_do: string[];
  topic_ids: string[];
  target_minutes: number;
  review_status: Unit["reviewStatus"];
}

interface UnitWordRow {
  unit_id: string;
  word_id: string;
  position: number;
}

interface UnitGrammarRow {
  unit_id: string;
  grammar_id: string;
  position: number;
}

interface ContentVersionRow {
  id: string;
  hash: string;
  generated_at: string;
  counts: Record<string, number>;
  created_at: string;
}

/** Latest published pack build, as recorded by scripts/sync-spine.ts. */
export interface ContentVersion {
  id: string;
  hash: string;
  generatedAt: string;
  counts: SpineManifest["counts"] & Record<string, number>;
  createdAt: string;
}

const toWord = (row: WordRow): Word => ({
  id: row.id,
  hanzi: row.hanzi,
  sense: row.sense,
  pinyin: row.pinyin,
  pinyinNumeric: row.pinyin_numeric,
  tones: row.tones as Word["tones"],
  band: row.band,
  bands: row.bands,
  pos: row.pos,
  meanings: row.meanings,
  reviewFlags: row.review_flags,
  radical: row.radical,
  frequency: row.frequency,
  chars: row.chars,
  unitId: row.unit_id,
  audioKey: row.audio_key,
  sources: row.sources,
});

const toGrammar = (row: GrammarRow): GrammarPoint => ({
  id: row.id,
  band: row.band,
  order: row.sort_order,
  category: row.category,
  categoryEnglish: row.category_english,
  subcategory: row.subcategory,
  detail: row.detail,
  title: row.title,
  titleEnglish: row.title_english ?? null,
  pattern: row.pattern,
  explanation: row.explanation,
  explanationSource: row.explanation_source ?? "none",
  examples: row.examples,
  audioKey: row.audio_key,
  sources: row.sources ?? [],
});

const toUnit = (
  row: UnitRow,
  wordIds: string[],
  grammarIds: string[],
): Unit => ({
  id: row.id,
  band: row.band,
  index: row.unit_index,
  title: row.title,
  subtitle: row.subtitle,
  scenario: row.scenario,
  canDo: row.can_do,
  wordIds,
  grammarIds,
  topicIds: row.topic_ids,
  targetMinutes: row.target_minutes,
  reviewStatus: row.review_status,
});

/** Returns null when Supabase is not configured or unavailable in this scope. */
async function getClient(): Promise<ServerSupabase | null> {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return null;
  }

  try {
    return await createClient();
  } catch (error) {
    console.error(
      "[content/db] Could not create the Supabase server client; returning empty content.",
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}

async function hydrateUnits(
  supabase: ServerSupabase,
  rows: UnitRow[],
): Promise<Unit[]> {
  if (rows.length === 0) return [];

  const ids = rows.map((row) => row.id);
  const [wordsResult, grammarResult] = await Promise.all([
    supabase
      .from("hsk_unit_words")
      .select("unit_id, word_id, position")
      .in("unit_id", ids)
      .order("position", { ascending: true }),
    supabase
      .from("hsk_unit_grammar")
      .select("unit_id, grammar_id, position")
      .in("unit_id", ids)
      .order("position", { ascending: true }),
  ]);

  if (wordsResult.error) {
    console.error(
      `[content/db] hsk_unit_words read failed: ${wordsResult.error.message}`,
    );
  }
  if (grammarResult.error) {
    console.error(
      `[content/db] hsk_unit_grammar read failed: ${grammarResult.error.message}`,
    );
  }

  const wordIdsByUnit = new Map<string, string[]>();
  for (const link of (wordsResult.data ?? []) as UnitWordRow[]) {
    const list = wordIdsByUnit.get(link.unit_id) ?? [];
    list.push(link.word_id);
    wordIdsByUnit.set(link.unit_id, list);
  }

  const grammarIdsByUnit = new Map<string, string[]>();
  for (const link of (grammarResult.data ?? []) as UnitGrammarRow[]) {
    const list = grammarIdsByUnit.get(link.unit_id) ?? [];
    list.push(link.grammar_id);
    grammarIdsByUnit.set(link.unit_id, list);
  }

  return rows.map((row) =>
    toUnit(
      row,
      wordIdsByUnit.get(row.id) ?? [],
      grammarIdsByUnit.get(row.id) ?? [],
    ),
  );
}

/** All units, ascending by band then unit index. Optionally filtered to a band. */
export async function getUnitsFromDb(band?: HskBand): Promise<Unit[]> {
  const supabase = await getClient();
  if (!supabase) return [];

  let query = supabase
    .from("hsk_units")
    .select("*")
    .order("band", { ascending: true })
    .order("unit_index", { ascending: true });

  if (band !== undefined) {
    query = query.eq("band", band);
  }

  const { data, error } = await query;
  if (error) {
    console.error(`[content/db] hsk_units read failed: ${error.message}`);
    return [];
  }

  return hydrateUnits(supabase, (data ?? []) as UnitRow[]);
}

/** One unit with its word and grammar ids, or null when it does not exist. */
export async function getUnitFromDb(id: string): Promise<Unit | null> {
  const supabase = await getClient();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("hsk_units")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error) {
    console.error(`[content/db] hsk_units read failed: ${error.message}`);
    return null;
  }
  if (!data) return null;

  const [unit] = await hydrateUnits(supabase, [data as UnitRow]);
  return unit ?? null;
}

/** Words belonging to a unit, ordered by word id (stable across requests). */
export async function getWordsForUnitFromDb(id: string): Promise<Word[]> {
  const supabase = await getClient();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("hsk_words")
    .select("*")
    .eq("unit_id", id)
    .order("id", { ascending: true });

  if (error) {
    console.error(`[content/db] hsk_words read failed: ${error.message}`);
    return [];
  }

  return ((data ?? []) as WordRow[]).map(toWord);
}

/** Grammar points taught in a unit, in syllabus order. */
export async function getGrammarForUnitFromDb(
  id: string,
): Promise<GrammarPoint[]> {
  const supabase = await getClient();
  if (!supabase) return [];

  const { data: links, error: linkError } = await supabase
    .from("hsk_unit_grammar")
    .select("grammar_id, position")
    .eq("unit_id", id)
    .order("position", { ascending: true });

  if (linkError) {
    console.error(
      `[content/db] hsk_unit_grammar read failed: ${linkError.message}`,
    );
    return [];
  }

  const grammarIds = ((links ?? []) as UnitGrammarRow[]).map(
    (link) => link.grammar_id,
  );
  if (grammarIds.length === 0) return [];

  const { data, error } = await supabase
    .from("hsk_grammar_points")
    .select("*")
    .in("id", grammarIds);

  if (error) {
    console.error(
      `[content/db] hsk_grammar_points read failed: ${error.message}`,
    );
    return [];
  }

  const byId = new Map(
    ((data ?? []) as GrammarRow[]).map((row) => [row.id, toGrammar(row)]),
  );
  return grammarIds
    .map((grammarId) => byId.get(grammarId))
    .filter((grammar): grammar is GrammarPoint => Boolean(grammar));
}

/** Newest hsk_content_versions row, or null when nothing has been synced. */
export async function getContentVersion(): Promise<ContentVersion | null> {
  const supabase = await getClient();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("hsk_content_versions")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error(
      `[content/db] hsk_content_versions read failed: ${error.message}`,
    );
    return null;
  }
  if (!data) return null;

  const row = data as ContentVersionRow;
  return {
    id: row.id,
    hash: row.hash,
    generatedAt: row.generated_at,
    counts: row.counts as ContentVersion["counts"],
    createdAt: row.created_at,
  };
}
