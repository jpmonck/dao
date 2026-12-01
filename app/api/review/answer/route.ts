import { NextRequest, NextResponse } from "next/server";

import type { IntervalPreview, Rating } from "@/lib/spaced-repetition";
import { createClient } from "@/lib/supabase/server";
import { isMissingTable, missingTableMessage } from "@/lib/supabase/missing-table";
import {
  applyRating,
  PROGRESS_COLUMNS,
  type ProgressRow,
} from "@/lib/review/session";

/**
 * POST /api/review/answer
 *
 * Body: `{ itemKind, itemId, rating }` with rating 1 (Again) .. 4 (Easy).
 * Scheduling state is read from `hsk_item_progress`; any extra client-supplied
 * field (including stability or difficulty) is rejected rather than trusted.
 */

export const dynamic = "force-dynamic";

const ALLOWED_FIELDS = new Set(["itemKind", "itemId", "rating"]);
const RATINGS: readonly Rating[] = [1, 2, 3, 4];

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

function previewPayload(preview: Record<Rating, IntervalPreview>) {
  const out = {} as Record<
    Rating,
    {
      rating: Rating;
      label: IntervalPreview["label"];
      intervalDays: number;
      intervalMinutes: number;
      due: string;
      state: IntervalPreview["state"];
    }
  >;
  for (const rating of RATINGS) {
    const entry = preview[rating];
    out[rating] = {
      rating,
      label: entry.label,
      intervalDays: entry.intervalDays,
      intervalMinutes: entry.intervalMinutes,
      due: entry.due.toISOString(),
      state: entry.state,
    };
  }
  return out;
}

export async function POST(req: NextRequest) {
  if (!supabaseConfigured()) {
    return json({ error: "Supabase is not configured." }, 503);
  }

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth?.user) {
    return json({ error: "Sign in to review." }, 401);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Body must be valid JSON." }, 400);
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ error: "Body must be a JSON object." }, 400);
  }

  const record = body as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!ALLOWED_FIELDS.has(key)) {
      return json({ error: `Unexpected field: ${key}.` }, 400);
    }
  }

  const { itemKind, itemId, rating } = record;

  if (itemKind !== "word" && itemKind !== "character") {
    return json({ error: "itemKind must be 'word' or 'character'." }, 400);
  }

  if (typeof itemId !== "string") {
    return json({ error: "itemId must be a string." }, 400);
  }

  const trimmedId = itemId.trim();
  if (trimmedId.length === 0 || trimmedId.length > 128) {
    return json({ error: "itemId is not valid." }, 400);
  }

  if (rating !== 1 && rating !== 2 && rating !== 3 && rating !== 4) {
    return json(
      { error: "rating must be an integer from 1 (Again) to 4 (Easy)." },
      400,
    );
  }

  const safeRating: Rating = rating;

  const { data: stored, error } = await supabase
    .from("hsk_item_progress")
    .select(PROGRESS_COLUMNS)
    .eq("user_id", auth.user.id)
    .eq("item_kind", itemKind)
    .eq("item_id", trimmedId)
    .maybeSingle();

  if (isMissingTable(error)) {
    return json({ error: missingTableMessage("hsk_item_progress") }, 503);
  }

  if (error) {
    return json({ error: "Could not load this card." }, 500);
  }

  if (!stored) {
    return json({ error: "No progress found for that item." }, 404);
  }

  const now = new Date();
  const result = applyRating(stored as ProgressRow, safeRating, now);

  const { error: saveError } = await supabase
    .from("hsk_item_progress")
    .upsert(
      { ...result.row, updated_at: now.toISOString() },
      { onConflict: "user_id,item_kind,item_id" },
    );

  if (isMissingTable(saveError)) {
    return json({ error: missingTableMessage("hsk_item_progress") }, 503);
  }

  if (saveError) {
    return json({ error: "Could not save this answer." }, 500);
  }

  return json({
    next: {
      due: result.card.due.toISOString(),
      intervalDays: result.intervalDays,
      state: result.card.state,
    },
    preview: previewPayload(result.preview),
  });
}
