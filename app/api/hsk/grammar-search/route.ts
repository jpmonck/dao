import { NextRequest, NextResponse } from "next/server";

import { searchGrammar } from "@/lib/content/load";

/**
 * Grammar search over the 593 official HSK grammar points.
 *
 *   GET /api/hsk/grammar-search?q=比&limit=20
 *
 * Matches Chinese and English titles, patterns, categories and explanations.
 */
export const revalidate = 3600;

export function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
  const limitRaw = Number(req.nextUrl.searchParams.get("limit") ?? "20");
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 100) : 20;

  if (q.length === 0) {
    return NextResponse.json({ query: q, count: 0, results: [] });
  }

  const results = searchGrammar(q, limit);
  return NextResponse.json(
    { query: q, count: results.length, results },
    {
      headers: {
        "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
      },
    },
  );
}
