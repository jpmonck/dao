import { NextRequest, NextResponse } from "next/server";

import type { HskBand } from "@/content/schema";
import { getGrammar } from "@/lib/content/load";
import { exampleCoverage, generateExercises } from "@/lib/drills/grammar";

/**
 * Grammar drills from the official HSK examples.
 *
 *   GET /api/drills/grammar?band=1&count=10&seed=7&grammar=g012,g013
 *
 * Everything is deterministic for a given band/count/seed/grammar filter, so
 * this is safe to cache at the edge for an hour. Invalid input is rejected
 * rather than silently defaulted; a band with no usable examples is a 404, and
 * a request that can only produce a shorter set returns that shorter set.
 */
export function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;

  const bandRaw = searchParams.get("band");
  if (bandRaw === null || bandRaw.trim() === "") {
    return bad("band is required and must be an integer from 1 to 7");
  }
  const bandNumber = Number(bandRaw);
  if (!Number.isInteger(bandNumber) || bandNumber < 1 || bandNumber > 7) {
    return bad("band must be an integer from 1 to 7");
  }
  const band = bandNumber as HskBand;

  const countRaw = searchParams.get("count") ?? "10";
  const count = Number(countRaw);
  if (!Number.isInteger(count) || count < 1 || count > 50) {
    return bad("count must be an integer from 1 to 50");
  }

  const seedRaw = searchParams.get("seed") ?? "1";
  if (seedRaw.trim() === "") return bad("seed must be an integer");
  const seed = Number(seedRaw);
  if (!Number.isSafeInteger(seed)) {
    return bad("seed must be an integer");
  }

  const grammarRaw = searchParams.get("grammar");
  let grammarIds: string[] | undefined;
  if (grammarRaw !== null) {
    const ids = grammarRaw.split(",").map((id) => id.trim());
    if (ids.length === 0 || ids.some((id) => !/^g\d{3}$/.test(id))) {
      return bad("grammar must be a comma-separated list of ids like g012,g013");
    }
    grammarIds = Array.from(new Set(ids));

    for (const id of grammarIds) {
      const point = getGrammar(id);
      if (!point) return bad(`unknown grammar point ${id}`);
      if (point.band !== band) {
        return bad(
          `${id} belongs to HSK ${point.band === 7 ? "7-9" : point.band}, not HSK ${band === 7 ? "7-9" : band}`,
        );
      }
    }
  }

  const coverage = exampleCoverage(band);
  if (coverage.usableExamples === 0) {
    return NextResponse.json(
      { error: `HSK ${band === 7 ? "7-9" : band} has no usable official examples for a drill` },
      { status: 404 },
    );
  }

  const exercises = generateExercises({ band, count, seed, grammarIds });
  if (exercises.length === 0) {
    return NextResponse.json(
      { error: "No drill can be built for the requested grammar points in this band" },
      { status: 404 },
    );
  }

  return NextResponse.json(
    { exercises, coverage },
    { headers: { "Cache-Control": "public, s-maxage=3600" } },
  );
}

function bad(message: string) {
  return NextResponse.json({ error: message }, { status: 400 });
}
