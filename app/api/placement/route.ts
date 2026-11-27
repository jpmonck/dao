import { NextRequest, NextResponse } from "next/server";

import type { HskBand } from "@/content/schema";
import {
  buildPlacementTest,
  PLACEMENT_DEFAULT_ITEMS,
  PLACEMENT_MAX_ITEMS,
  PLACEMENT_MIN_ITEMS,
} from "@/lib/placement/test";

/**
 * Seeded HSK placement items.
 *
 *   GET /api/placement?band=1&count=20&seed=5
 *
 * `band` is the learner's best guess, not a filter: the ladder always starts
 * at HSK 1 and probes up to two bands above the guess.
 *
 * The payload is the full `PlacementTest` minus nothing that would leak an
 * answer inline: options are `{ id, gloss }` pairs and the item carries an
 * opaque `answerId`. There is deliberately no per-option `correct` flag and no
 * explanation, so the wire format cannot be mistaken for practice feedback.
 * The key has to ship because grading runs on the client, in the exported pure
 * `gradePlacement`. Everything is deterministic for a given band/count/seed,
 * so the response is cacheable at the edge for an hour.
 *
 * Invalid input is a 400, not a silent default.
 */
export const runtime = "nodejs";
export const revalidate = 3600;

const DEFAULT_BAND = 1;
const DEFAULT_SEED = 1;

function badRequest(message: string): NextResponse {
  return NextResponse.json({ error: message }, { status: 400 });
}

/** Strict base-10 integers only: "1.5", "1e3" and "" are rejected. */
function parseInteger(raw: string, min: number, max: number): number | null {
  if (!/^-?\d+$/.test(raw)) return null;
  const value = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(value) || value < min || value > max) return null;
  return value;
}

export function GET(request: NextRequest): NextResponse {
  const params = request.nextUrl.searchParams;

  let band = DEFAULT_BAND;
  if (params.has("band")) {
    const parsed = parseInteger(params.get("band") ?? "", 1, 7);
    if (parsed === null) {
      return badRequest("band must be an integer from 1 to 7");
    }
    band = parsed;
  }

  let count = PLACEMENT_DEFAULT_ITEMS;
  if (params.has("count")) {
    const parsed = parseInteger(
      params.get("count") ?? "",
      PLACEMENT_MIN_ITEMS,
      PLACEMENT_MAX_ITEMS,
    );
    if (parsed === null) {
      return badRequest(
        `count must be an integer from ${PLACEMENT_MIN_ITEMS} to ${PLACEMENT_MAX_ITEMS}`,
      );
    }
    count = parsed;
  }

  let seed = DEFAULT_SEED;
  if (params.has("seed")) {
    const raw = params.get("seed") ?? "";
    if (!/^-?\d+$/.test(raw)) {
      return badRequest("seed must be an integer");
    }
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isSafeInteger(parsed)) {
      return badRequest("seed must be an integer");
    }
    seed = parsed;
  }

  const test = buildPlacementTest({
    startBand: band as HskBand,
    maxItems: count,
    seed,
  });

  return NextResponse.json(test, {
    headers: {
      "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
