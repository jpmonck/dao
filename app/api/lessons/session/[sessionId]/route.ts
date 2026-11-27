import { NextRequest, NextResponse } from "next/server";

import {
  createEmptyCard,
  schedule,
} from "@/lib/spaced-repetition";
import { getLessonScript } from "@/lib/content/load";
import {
  completedSegmentCount,
  summariseSession,
  toProgressUpdates,
  validateEvents,
  type LessonEvent,
} from "@/lib/lessons/session";
import {
  PROGRESS_COLUMNS,
  toFsrsCard,
  toProgressRow,
  type ProgressRow,
} from "@/lib/review/session";
import { createClient } from "@/lib/supabase/server";

/**
 * PATCH /api/lessons/session/[sessionId]
 *
 * Body: `{ events?: LessonEvent[], complete?: boolean }`
 *
 * Appends telemetry, recomputes duration/segments, and (when `complete`) writes
 * FSRS cards to `hsk_item_progress` so the lesson feeds the review queue.
 *
 * Ownership is enforced twice: RLS on `hsk_lesson_sessions`, plus an explicit
 * `user_id` filter on every read and write.
 */

export const dynamic = "force-dynamic";

const MISSING_TABLE_HINT =
  "Apply scripts/011_hsk_spine_schema.sql to this Supabase project (it creates hsk_lesson_sessions and hsk_item_progress).";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function supabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}

function isMissingTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    /does not exist|schema cache|could not find the table/i.test(
      error.message ?? "",
    )
  );
}

function unavailable() {
  return json(
    {
      error: "hsk_lesson_sessions is not available in this database.",
      hint: MISSING_TABLE_HINT,
    },
    503,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  if (!supabaseConfigured()) {
    return json({ error: "Supabase is not configured." }, 503);
  }

  const { sessionId } = await params;
  if (!UUID_PATTERN.test(sessionId)) {
    return json({ error: "sessionId is not a valid id." }, 400);
  }

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth?.user) {
    return json({ error: "Sign in to record lesson progress." }, 401);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Body must be valid JSON." }, 400);
  }

  if (!isRecord(body)) {
    return json({ error: "Body must be a JSON object." }, 400);
  }

  for (const key of Object.keys(body)) {
    if (key !== "events" && key !== "complete") {
      return json({ error: `Unexpected field: ${key}.` }, 400);
    }
  }

  const complete = body.complete === true;
  if (body.complete !== undefined && typeof body.complete !== "boolean") {
    return json({ error: "complete must be a boolean." }, 400);
  }

  const rawEvents = body.events === undefined ? [] : body.events;
  const incoming = validateEvents(rawEvents);
  if (!incoming.ok) {
    return json({ error: incoming.error }, 400);
  }

  // RLS protects this row, and the explicit user_id filter makes the ownership
  // requirement visible at the call site.
  const { data: stored, error: loadError } = await supabase
    .from("hsk_lesson_sessions")
    .select(
      "id,user_id,unit_id,started_at,ended_at,duration_seconds,segments_completed,payload",
    )
    .eq("id", sessionId)
    .eq("user_id", auth.user.id)
    .maybeSingle();

  if (isMissingTable(loadError)) return unavailable();
  if (loadError) {
    return json({ error: "Could not load this lesson session." }, 500);
  }
  if (!stored) {
    return json({ error: "Lesson session not found." }, 404);
  }

  const session = stored as Record<string, unknown>;
  const unitId = typeof session.unit_id === "string" ? session.unit_id : "";
  const built = unitId ? getLessonScript(unitId) : null;
  if (!built) {
    return json({ error: `Unknown unit '${unitId}'.` }, 404);
  }
  const script = built.script;

  const payload = isRecord(session.payload) ? session.payload : {};
  const storedEvents = Array.isArray(payload.events) ? payload.events : [];
  const merged = validateEvents([...storedEvents, ...incoming.events]);
  if (!merged.ok) {
    return json({ error: merged.error }, 400);
  }

  const events: LessonEvent[] = merged.events;
  const lastAt = events.length > 0 ? events[events.length - 1].at : 0;
  const hasCompleteMarker = events.some((event) => event.type === "complete");
  if (complete && !hasCompleteMarker) {
    // The close is itself telemetry; equal `at` is allowed by validateEvents.
    events.push({ type: "complete", at: lastAt });
  }

  const now = new Date();
  const baseSummary = summariseSession(script, events);
  const summary = {
    ...baseSummary,
    // The DB timestamp is authoritative for display once the session exists.
    startedAt:
      typeof session.started_at === "string"
        ? session.started_at
        : baseSummary.startedAt,
  };

  const durationSeconds = Math.max(
    0,
    Math.round(baseSummary.listenedMs / 1_000),
  );
  const segmentsCompleted = completedSegmentCount(script, events);

  // Write review cards before closing the session so a failed write leaves the
  // session open for a retry.
  const alreadySynced =
    typeof payload.progressSyncedAt === "string" &&
    payload.progressSyncedAt.length > 0;

  let updatedCards = 0;
  if (complete && !alreadySynced) {
    const updates = toProgressUpdates(script, events, script.targets);
    if (updates.length > 0) {
      const wordIds = Array.from(new Set(updates.map((u) => u.wordId)));

      const { data: existingRows, error: progressReadError } = await supabase
        .from("hsk_item_progress")
        .select(PROGRESS_COLUMNS)
        .eq("user_id", auth.user.id)
        .eq("item_kind", "word")
        .in("item_id", wordIds);

      if (isMissingTable(progressReadError)) return unavailable();
      if (progressReadError) {
        return json({ error: "Could not read review progress." }, 500);
      }

      const existing = new Map<string, ProgressRow>();
      for (const row of (existingRows ?? []) as ProgressRow[]) {
        existing.set(row.item_id, row);
      }

      const rows = updates.map(({ wordId, rating }) => {
        const prior = existing.get(wordId);
        // Existing scheduling state wins: toFsrsCard reads stability,
        // difficulty, reps, lapses, due and state from the stored row instead
        // of starting a fresh card.
        const card = prior ? toFsrsCard(prior, now) : createEmptyCard(now);
        const result = schedule(card, rating, now);
        return {
          ...toProgressRow(result.card, {
            userId: auth.user.id,
            itemKind: "word",
            itemId: wordId,
          }),
          updated_at: now.toISOString(),
        };
      });

      const { error: progressWriteError } = await supabase
        .from("hsk_item_progress")
        .upsert(rows, { onConflict: "user_id,item_kind,item_id" });

      if (isMissingTable(progressWriteError)) return unavailable();
      if (progressWriteError) {
        return json({ error: "Could not update the review queue." }, 500);
      }

      updatedCards = rows.length;
    }
  }

  const nextPayload: Record<string, unknown> = {
    ...payload,
    events,
  };
  if (complete) {
    nextPayload.progressSyncedAt = now.toISOString();
  }

  const update: Record<string, unknown> = {
    payload: nextPayload,
    duration_seconds: durationSeconds,
    segments_completed: segmentsCompleted,
  };
  if (complete) update.ended_at = now.toISOString();

  const { error: saveError } = await supabase
    .from("hsk_lesson_sessions")
    .update(update)
    .eq("id", sessionId)
    .eq("user_id", auth.user.id);

  if (isMissingTable(saveError)) return unavailable();
  if (saveError) {
    return json({ error: "Could not save this lesson session." }, 500);
  }

  return json({ ok: true, summary, updatedCards });
}
