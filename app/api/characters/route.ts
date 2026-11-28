import { NextRequest, NextResponse } from "next/server";

import { searchCharacters } from "@/lib/content/load";

/**
 * GET /api/characters?q=...&limit=40
 *
 * Public character search over every character with a recorded meaning. No
 * account, no database: the index is built at build time and read from disk.
 */

export const revalidate = 3600;

export function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
  const limitRaw = Number(req.nextUrl.searchParams.get("limit") ?? "40");
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 200) : 40;

  if (q.length === 0) {
    return NextResponse.json({ query: q, count: 0, results: [] });
  }

  const results = searchCharacters(q, limit);
  return NextResponse.json(
    { query: q, count: results.length, results },
    {
      headers: {
        "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
      },
    },
  );
}
