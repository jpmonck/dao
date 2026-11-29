import { NextRequest, NextResponse } from "next/server";

import { getUnit } from "@/lib/content/load";
import { createClient } from "@/lib/supabase/server";

/**
 * /api/lessons/session
 *
 * POST  start a lesson session for a unit -> { sessionId }
 * GET   the current user's 20 most recent sessions, with unit titles
 *
 * Telemetry lives in `public.hsk_lesson_sessions`
 * (scripts/011_hsk_spine_schema.sql). There is no FK to the content mirror, so
 * unit titles are resolved from the generated spine at read time.
 */

export const dynamic = "force-dynamic";

const MISSING_TABLE_HINT =
  "Apply scripts/011_hsk_spine_schema.sql to this Supabase project (it creates hsk_lesson_sessions and hsk_item_progress).";

const MAX_UNIT_ID_LENGTH = 128;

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

export async function POST(req: NextRequest) {
  if (!supabaseConfigured()) {
    return json({ error: "Supabase is not configured." }, 503);
  }

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth?.user) {
    // Not a wall: the lesson itself works without an account. This endpoint
    // only records a session, and a record needs someone to belong to.
    return json(
      { error: "Not signed in. The lesson works without an account; sign-in only records it." },
      401,
    );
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
    if (key !== "unitId") {
      return json({ error: `Unexpected field: ${key}.` }, 400);
    }
  }

  const { unitId } = body;
  if (typeof unitId !== "string") {
    return json({ error: "unitId must be a string." }, 400);
  }

  const trimmedUnitId = unitId.trim();
  if (
    trimmedUnitId.length === 0 ||
    trimmedUnitId.length > MAX_UNIT_ID_LENGTH
  ) {
    return json({ error: "unitId is not valid." }, 400);
  }

  const unit = getUnit(trimmedUnitId);
  if (!unit) {
    return json({ error: `Unknown unit '${trimmedUnitId}'.` }, 404);
  }

  const now = new Date();
  const { data: inserted, error } = await supabase
    .from("hsk_lesson_sessions")
    .insert({
      user_id: auth.user.id,
      unit_id: unit.id,
      started_at: now.toISOString(),
      payload: { events: [] },
    })
    .select("id")
    .single();

  if (isMissingTable(error)) return unavailable();
  if (error || !inserted) {
    return json({ error: "Could not start this lesson." }, 500);
  }

  return json({ sessionId: inserted.id as string });
}

export async function GET() {
  if (!supabaseConfigured()) {
    return json({ error: "Supabase is not configured." }, 503);
  }

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth?.user) {
    return json({ error: "Sign in to see your lessons." }, 401);
  }

  const { data, error } = await supabase
    .from("hsk_lesson_sessions")
    .select(
      "id,unit_id,started_at,ended_at,duration_seconds,segments_completed,payload",
    )
    .eq("user_id", auth.user.id)
    .order("started_at", { ascending: false })
    .limit(20);

  if (isMissingTable(error)) return unavailable();
  if (error) {
    return json({ error: "Could not load lesson sessions." }, 500);
  }

  const sessions = (data ?? []).map((row) => {
    const record = row as Record<string, unknown>;
    const unitId = typeof record.unit_id === "string" ? record.unit_id : "";
    const unit = unitId ? getUnit(unitId) : null;
    const payload = isRecord(record.payload) ? record.payload : {};
    const events = Array.isArray(payload.events) ? payload.events : [];

    return {
      id: record.id,
      unitId,
      unitTitle: unit?.title ?? null,
      band: unit?.band ?? null,
      startedAt: record.started_at,
      endedAt: record.ended_at,
      durationSeconds: record.duration_seconds,
      segmentsCompleted: record.segments_completed,
      eventCount: events.length,
      ended: record.ended_at !== null && record.ended_at !== undefined,
    };
  });

  return json({ sessions });
}
