import { NextRequest, NextResponse } from "next/server";

import type { HskBand } from "@/content/schema";
import {
  generateListening,
  listeningCoverage,
  type ListeningKind,
} from "@/lib/drills/listening";

/**
 * Listening comprehension items from the authored dialogue corpus.
 *
 *   GET /api/drills/listening?band=3&count=8&seed=1&kind=audio
 *
 * `kind=audio` plays a real line and asks for its meaning; `kind=meaning`
 * shows the English and asks which Chinese line says it. Everything is
 * deterministic for a given band/count/seed/kind, so the response is cacheable
 * at the edge for an hour. Invalid input is a 400, never a silent default.
 */
export const runtime = "nodejs";
export const revalidate = 3600;

const DEFAULT_COUNT = 8;
const MIN_COUNT = 1;
const MAX_COUNT = 30;
const DEFAULT_SEED = 1;
const DEFAULT_KIND: ListeningKind = "audio";

function badRequest(message: string): NextResponse {
  return NextResponse.json({ error: message }, { status: 400 });
}

function parseInteger(raw: string | null, min: number, max: number): number | null {
  if (raw === null) return null;
  if (!/^-?\d+$/.test(raw)) return null;
  const value = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(value) || value < min || value > max) return null;
  return value;
}

export function GET(request: NextRequest): NextResponse {
  const params = request.nextUrl.searchParams;

  const bandRaw = params.get("band");
  if (bandRaw === null || bandRaw.trim() === "") {
    return badRequest("band is required and must be an integer from 1 to 7");
  }
  const band = parseInteger(bandRaw, 1, 7);
  if (band === null) {
    return badRequest("band must be an integer from 1 to 7");
  }

  let count = DEFAULT_COUNT;
  if (params.has("count")) {
    const parsed = parseInteger(params.get("count"), MIN_COUNT, MAX_COUNT);
    if (parsed === null) {
      return badRequest(`count must be an integer from ${MIN_COUNT} to ${MAX_COUNT}`);
    }
    count = parsed;
  }

  let seed = DEFAULT_SEED;
  if (params.has("seed")) {
    const parsed = parseInteger(params.get("seed"), Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER);
    if (parsed === null) return badRequest("seed must be an integer");
    seed = parsed;
  }

  let kind: ListeningKind = DEFAULT_KIND;
  if (params.has("kind")) {
    const raw = params.get("kind");
    if (raw !== "audio" && raw !== "meaning") {
      return badRequest("kind must be audio or meaning");
    }
    kind = raw;
  }

  const coverage = listeningCoverage(band as HskBand);
  if (coverage.lines < 3) {
    return NextResponse.json(
      { error: `HSK ${band === 7 ? "7-9" : band} has too few authored dialogue lines for a listening drill` },
      { status: 404 },
    );
  }

  const items = generateListening({
    band: band as HskBand,
    count,
    seed,
    kind,
  });

  return NextResponse.json(
    { items, coverage },
    {
      headers: {
        "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
      },
    },
  );
}
