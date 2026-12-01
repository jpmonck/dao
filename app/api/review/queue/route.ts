import { NextRequest, NextResponse } from "next/server";

import {
  getCharacter,
  getUnits,
  getWord,
  getWordsByIds,
} from "@/lib/content/load";
import { createClient } from "@/lib/supabase/server";
import { isMissingTable, missingTableMessage } from "@/lib/supabase/missing-table";
import {
  assembleReviewQueue,
  buildSeedRows,
  itemKindFor,
  PROGRESS_COLUMNS,
  type ProgressRow,
  type ReviewContent,
  type ReviewItemKind,
} from "@/lib/review/session";

/**
 * GET /api/review/queue
 *
 * Returns `{ items, summary }` for the signed-in learner: due cards ordered by
 * due date, mixed with a small share of never-seen cards. A learner with no
 * rows at all is seeded with the first unit of HSK 1 so the feature works on
 * their first visit.
 */

export const dynamic = "force-dynamic";

const DUE_LIMIT = 40;
const SEED_LIMIT = 12;
const DEFAULT_SEED = 1;

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
    },
  });
}

function supabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}

function resolveContent(row: ProgressRow): ReviewContent | null {
  const word = getWord(row.item_id);
  if (word) {
    return {
      hanzi: word.hanzi,
      pinyin: word.pinyin,
      gloss: word.meanings[0] ?? "",
      band: word.band,
      unitId: word.unitId,
    };
  }

  // Character items may be stored either by word id (single-hanzi syllabus
  // rows) or by the glyph itself.
  if (row.item_kind === "character") {
    const character = getCharacter(row.item_id);
    if (character) {
      return {
        hanzi: character.hanzi,
        pinyin: character.pinyin,
        gloss: "",
        band: character.band,
        unitId: null,
      };
    }
  }

  return null;
}

function seedItems(): Array<{ itemId: string; kind: ReviewItemKind }> {
  const bandOne = getUnits(1);
  const unit = bandOne.find((candidate) => candidate.index === 1) ?? bandOne[0];
  if (!unit) return [];
  return getWordsByIds(unit.wordIds)
    .slice(0, SEED_LIMIT)
    .map((word) => ({ itemId: word.id, kind: itemKindFor(word) }));
}

export async function GET(req: NextRequest) {
  if (!supabaseConfigured()) {
    return json({ error: "Supabase is not configured." }, 503);
  }

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth?.user) {
    return json({ error: "Sign in to review." }, 401);
  }

  const now = new Date();
  const rawSeed = req.nextUrl.searchParams.get("seed");
  const parsedSeed = rawSeed === null ? Number.NaN : Number(rawSeed);
  const seed = Number.isFinite(parsedSeed)
    ? Math.trunc(parsedSeed)
    : DEFAULT_SEED;

  const { data: progress, error } = await supabase
    .from("hsk_item_progress")
    .select(PROGRESS_COLUMNS)
    .eq("user_id", auth.user.id)
    .lte("due", now.toISOString())
    .order("due", { ascending: true })
    .limit(DUE_LIMIT);

  if (isMissingTable(error)) {
    return json({ error: missingTableMessage("hsk_item_progress") }, 503);
  }
  if (error) {
    return json({ error: "Could not load review progress." }, 500);
  }

  let rows = (progress ?? []) as ProgressRow[];

  const { count, error: countError } = await supabase
    .from("hsk_item_progress")
    .select("id", { count: "exact", head: true })
    .eq("user_id", auth.user.id);

  if (isMissingTable(countError)) {
    return json({ error: missingTableMessage("hsk_item_progress") }, 503);
  }
  if (countError) {
    return json({ error: "Could not load review progress." }, 500);
  }

  if (!count) {
    const items = seedItems();
    if (items.length > 0) {
      const seedRows = buildSeedRows(auth.user.id, items, now);
      const { error: seedError } = await supabase
        .from("hsk_item_progress")
        .upsert(seedRows, {
          onConflict: "user_id,item_kind,item_id",
          ignoreDuplicates: true,
        });
      if (isMissingTable(seedError)) {
        return json({ error: missingTableMessage("hsk_item_progress") }, 503);
      }
      if (seedError) {
        return json({ error: "Could not start the review queue." }, 500);
      }
      rows = seedRows;
    }
  }

  const queue = assembleReviewQueue({
    rows,
    resolve: resolveContent,
    limit: DUE_LIMIT,
    seed,
  });

  return json(queue);
}
