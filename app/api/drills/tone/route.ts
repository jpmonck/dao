import { NextRequest, NextResponse } from "next/server";

import {
  buildMinimalPairIndex,
  getMinimalPairStats,
  pickTrials,
} from "@/lib/drills/minimal-pairs";

/**
 * Tone minimal-pair trials.
 *
 * GET /api/drills/tone?count=10&seed=123&band=1&syllables=2
 *
 * Public corpus data, no user state. The payload is cacheable at the edge for
 * an hour; `seed` makes a specific set reproducible. `syllables=2` switches
 * from single-tone contrasts to tone-sequence contrasts (with third-tone
 * sandhi applied to the labels).
 */
export const runtime = "nodejs";
export const revalidate = 3600;

const DEFAULT_COUNT = 10;
const MIN_COUNT = 1;
const MAX_COUNT = 40;
const DEFAULT_SEED = 1;

function badRequest(message: string): NextResponse {
  return NextResponse.json({ error: message }, { status: 400 });
}

function parseInteger(
  raw: string | null,
  min: number,
  max: number,
): number | null {
  if (raw === null) return null;
  if (!/^-?\d+$/.test(raw)) return null;

  const value = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(value) || value < min || value > max) return null;
  return value;
}

export function GET(request: NextRequest): NextResponse {
  const params = request.nextUrl.searchParams;

  const countRaw = params.get("count");
  let count = DEFAULT_COUNT;
  if (countRaw !== null) {
    const parsed = parseInteger(countRaw, MIN_COUNT, MAX_COUNT);
    if (parsed === null) {
      return badRequest(
        `count must be an integer between ${MIN_COUNT} and ${MAX_COUNT}`,
      );
    }
    count = parsed;
  }

  const seedRaw = params.get("seed");
  let seed = DEFAULT_SEED;
  if (seedRaw !== null) {
    const parsed = parseInteger(
      seedRaw,
      Number.MIN_SAFE_INTEGER,
      Number.MAX_SAFE_INTEGER,
    );
    if (parsed === null) {
      return badRequest("seed must be an integer");
    }
    seed = parsed;
  }

  let syllables: 1 | 2 | undefined;
  if (params.has("syllables")) {
    const parsed = parseInteger(params.get("syllables") ?? "", 1, 2);
    if (parsed === null) {
      return badRequest("syllables must be 1 or 2");
    }
    syllables = parsed as 1 | 2;
  }

  let focus: number[] | undefined;
  if (params.has("focus")) {
    const raw = params.get("focus") ?? "";
    const parts = raw.split(",").map((part) => part.trim());
    if (parts.length === 0 || parts.some((part) => !/^[1-4]$/.test(part))) {
      return badRequest("focus must be a comma-separated list of tones 1-4");
    }
    focus = Array.from(new Set(parts.map((part) => Number(part))));
  }

  const bandRaw = params.get("band");
  let bands: number[] | undefined;
  if (bandRaw !== null) {
    const parsed = parseInteger(bandRaw, 1, 7);
    if (parsed === null) {
      return badRequest("band must be an integer between 1 and 7");
    }
    bands = [parsed];
  }

  const index = buildMinimalPairIndex();
  const trials = pickTrials({ index, count, seed, bands, syllables, focus });
  const stats = getMinimalPairStats(index);

  return NextResponse.json(
    { trials, stats },
    {
      headers: {
        "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
      },
    },
  );
}
