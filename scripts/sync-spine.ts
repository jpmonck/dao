#!/usr/bin/env tsx
/**
 * Sync the generated HSK spine into Supabase.
 *
 *   pnpm tsx scripts/sync-spine.ts [--dry-run] [--force]
 *
 * Reads content/generated/{words,characters,grammar,tasks,topics,units}.json and
 * upserts them into the hsk_* tables created by scripts/011_hsk_spine_schema.sql.
 *
 * The sync is idempotent: every write is an upsert keyed on the pack's text id
 * (or the join tables' composite key). Rows are sent in batches of 500 because
 * words.json alone has ~10.9k rows.
 *
 * A sha256 over the packs is written to hsk_content_versions. If the newest
 * stored hash already matches, the run exits early unless --force is passed.
 *
 * Requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (the service
 * role bypasses RLS; content tables have no client write policies).
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import dotenv from "dotenv";

import type {
  CharacterEntry,
  GrammarPoint,
  SpineManifest,
  Task,
  Topic,
  Unit,
  Word,
} from "../content/schema";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

const GENERATED = path.join(process.cwd(), "content", "generated");
const BATCH_SIZE = 500;

const PACK_FILES = [
  "words",
  "characters",
  "grammar",
  "tasks",
  "topics",
  "units",
] as const;

type PackName = (typeof PACK_FILES)[number];

interface Pack<T> {
  name: PackName;
  raw: string;
  data: T;
}

function readPack<T>(name: PackName): Pack<T> {
  const file = path.join(GENERATED, `${name}.json`);
  const raw = fs.readFileSync(file, "utf8");
  return { name, raw, data: JSON.parse(raw) as T };
}

/** Stable hash over the source packs; identical packs always hash the same. */
function hashPacks(packs: ReadonlyArray<Pack<unknown>>): string {
  const hash = crypto.createHash("sha256");
  for (const pack of packs) {
    hash.update(pack.name);
    hash.update("\0");
    hash.update(pack.raw);
    hash.update("\0");
  }
  return hash.digest("hex");
}

function assertEnv(): { url: string; serviceKey: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    const missing = [
      ...(url ? [] : ["NEXT_PUBLIC_SUPABASE_URL"]),
      ...(serviceKey ? [] : ["SUPABASE_SERVICE_ROLE_KEY"]),
    ];
    console.error(
      `Missing required environment variable(s): ${missing.join(", ")}`,
    );
    console.error(
      "Add them to .env.local (the service role key is required because content tables are read-only under RLS).",
    );
    process.exit(1);
  }

  return { url, serviceKey };
}

// ---------------------------------------------------------------------------
// Row mapping: content/schema.ts camelCase -> snake_case columns
// ---------------------------------------------------------------------------

const toWordRow = (word: Word) => ({
  id: word.id,
  hanzi: word.hanzi,
  sense: word.sense,
  pinyin: word.pinyin,
  pinyin_numeric: word.pinyinNumeric,
  tones: word.tones,
  band: word.band,
  bands: word.bands,
  pos: word.pos,
  meanings: word.meanings,
  review_flags: word.reviewFlags,
  radical: word.radical,
  frequency: word.frequency,
  chars: word.chars,
  unit_id: word.unitId,
  audio_key: word.audioKey,
  sources: word.sources,
});

const toCharacterRow = (character: CharacterEntry) => ({
  id: character.id,
  hanzi: character.hanzi,
  pinyin: character.pinyin,
  tones: character.tones,
  radical: character.radical,
  strokes: character.strokes,
  band: character.band,
  writing: character.writing,
  words: character.words,
  audio_key: character.audioKey,
});

const toGrammarRow = (grammar: GrammarPoint) => ({
  id: grammar.id,
  band: grammar.band,
  sort_order: grammar.order,
  category: grammar.category,
  category_english: grammar.categoryEnglish,
  subcategory: grammar.subcategory,
  detail: grammar.detail,
  title: grammar.title,
  pattern: grammar.pattern,
  explanation: grammar.explanation,
  examples: grammar.examples,
  audio_key: grammar.audioKey,
});

const toTaskRow = (task: Task) => ({
  id: task.id,
  band: task.band,
  task_type: task.type,
  task_text: task.text,
});

const toTopicRow = (topic: Topic) => ({
  id: topic.id,
  band: topic.band,
  topic: topic.topic,
  subtopic: topic.subtopic,
  items: topic.items,
});

const toUnitRow = (unit: Unit) => ({
  id: unit.id,
  band: unit.band,
  unit_index: unit.index,
  title: unit.title,
  subtitle: unit.subtitle,
  scenario: unit.scenario,
  can_do: unit.canDo,
  topic_ids: unit.topicIds,
  target_minutes: unit.targetMinutes,
  review_status: unit.reviewStatus,
});

interface TablePlan {
  table: string;
  rows: Record<string, unknown>[];
  onConflict?: string;
  /**
   * Join tables are fully derived from units.json, so stale links are cleared
   * before re-inserting. Parents use upserts and are never cleared.
   */
  clearFirst?: boolean;
}

async function upsertChunked(
  supabase: SupabaseClient,
  plan: TablePlan,
): Promise<void> {
  const total = plan.rows.length;
  for (let start = 0; start < total; start += BATCH_SIZE) {
    const chunk = plan.rows.slice(start, start + BATCH_SIZE);
    const { error } = await supabase
      .from(plan.table)
      .upsert(chunk, plan.onConflict ? { onConflict: plan.onConflict } : undefined);

    if (error) {
      throw new Error(
        `${plan.table} upsert failed for rows ${start + 1}-${start + chunk.length}: ${error.message}` +
          (error.details ? ` (${error.details})` : "") +
          (error.hint ? ` — ${error.hint}` : ""),
      );
    }

    console.log(
      `  ${plan.table}: ${Math.min(start + BATCH_SIZE, total)}/${total} rows`,
    );
  }
}

function summarize(plan: TablePlan): string {
  const sample = JSON.stringify(plan.rows[0] ?? {});
  const truncated = sample.length > 300 ? `${sample.slice(0, 300)}…` : sample;
  const prefix = plan.clearFirst ? "clear existing rows, then " : "";
  return `${prefix}upsert ${plan.rows.length} rows — sample: ${truncated}`;
}

/** Clears a derived join table so removed links do not linger across builds. */
async function clearTable(
  supabase: SupabaseClient,
  plan: TablePlan,
): Promise<void> {
  const { error } = await supabase
    .from(plan.table)
    .delete()
    .gte("position", 0);

  if (error) {
    throw new Error(`${plan.table} clear failed: ${error.message}`);
  }

  console.log(`  ${plan.table}: cleared existing rows`);
}

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has("--dry-run");
  const force = args.has("--force");

  const packs = {
    words: readPack<Word[]>("words"),
    characters: readPack<CharacterEntry[]>("characters"),
    grammar: readPack<GrammarPoint[]>("grammar"),
    tasks: readPack<Task[]>("tasks"),
    topics: readPack<Topic[]>("topics"),
    units: readPack<Unit[]>("units"),
  };
  const manifest = JSON.parse(
    fs.readFileSync(path.join(GENERATED, "manifest.json"), "utf8"),
  ) as SpineManifest;

  const hash = hashPacks(PACK_FILES.map((name) => packs[name]));

  const wordRows = packs.words.data.map(toWordRow);
  const characterRows = packs.characters.data.map(toCharacterRow);
  const grammarRows = packs.grammar.data.map(toGrammarRow);
  const taskRows = packs.tasks.data.map(toTaskRow);
  const topicRows = packs.topics.data.map(toTopicRow);
  const unitRows = packs.units.data.map(toUnitRow);

  const unitWordRows = packs.units.data.flatMap((unit) =>
    unit.wordIds.map((wordId, position) => ({
      unit_id: unit.id,
      word_id: wordId,
      position,
    })),
  );
  const unitGrammarRows = packs.units.data.flatMap((unit) =>
    unit.grammarIds.map((grammarId, position) => ({
      unit_id: unit.id,
      grammar_id: grammarId,
      position,
    })),
  );

  const plans: TablePlan[] = [
    { table: "hsk_words", rows: wordRows },
    { table: "hsk_characters", rows: characterRows },
    { table: "hsk_grammar_points", rows: grammarRows },
    { table: "hsk_tasks", rows: taskRows },
    { table: "hsk_topics", rows: topicRows },
    { table: "hsk_units", rows: unitRows },
    {
      table: "hsk_unit_words",
      rows: unitWordRows,
      onConflict: "unit_id,word_id",
      clearFirst: true,
    },
    {
      table: "hsk_unit_grammar",
      rows: unitGrammarRows,
      onConflict: "unit_id,grammar_id",
      clearFirst: true,
    },
  ];

  const counts = {
    ...manifest.counts,
    unitWords: unitWordRows.length,
    unitGrammar: unitGrammarRows.length,
  };

  console.log(`HSK spine sync${dryRun ? " (dry run)" : ""}`);
  console.log(`  generatedAt: ${manifest.generatedAt}`);
  console.log(`  hash:        ${hash}`);
  console.log(
    `  rows:        ${Object.entries(counts)
      .map(([key, value]) => `${key}=${value}`)
      .join(" ")}`,
  );

  const { url, serviceKey } = assertEnv();
  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Version gate. A missing table means the migration has not been applied yet.
  const { data: latest, error: versionError } = await supabase
    .from("hsk_content_versions")
    .select("hash")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (versionError) {
    console.error(
      `Could not read hsk_content_versions: ${versionError.message}`,
    );
    console.error(
      "Apply the schema first: paste scripts/011_hsk_spine_schema.sql into the Supabase SQL editor (or run it with psql).",
    );
    process.exit(1);
  }

  const currentHash = (latest as { hash: string } | null)?.hash ?? null;
  if (!force && currentHash === hash) {
    console.log("Content hash already synced; nothing to do. Use --force to re-run.");
    return;
  }

  if (force) {
    console.log("  --force: ignoring the content version check.");
  }

  for (const plan of plans) {
    if (plan.rows.length === 0) {
      console.log(`  ${plan.table}: 0 rows (skipped)`);
      continue;
    }
    if (dryRun) {
      console.log(`  ${plan.table}: ${summarize(plan)}`);
      continue;
    }
    if (plan.clearFirst) {
      await clearTable(supabase, plan);
    }
    await upsertChunked(supabase, plan);
  }

  if (dryRun) {
    console.log(
      `  hsk_content_versions: would upsert hash ${hash} (generatedAt ${manifest.generatedAt})`,
    );
    console.log("Dry run complete; no rows were written.");
    return;
  }

  const { error: versionInsertError } = await supabase
    .from("hsk_content_versions")
    .upsert(
      {
        hash,
        generated_at: manifest.generatedAt,
        counts,
      },
      { onConflict: "hash" },
    );

  if (versionInsertError) {
    throw new Error(
      `hsk_content_versions upsert failed: ${versionInsertError.message}`,
    );
  }

  console.log(`  hsk_content_versions: recorded ${hash}`);
  console.log("Sync complete.");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
