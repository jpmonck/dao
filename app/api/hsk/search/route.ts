import { NextRequest, NextResponse } from "next/server";

import { searchWords } from "@/lib/content/load";

/**
 * Word search across hanzi, marked pinyin, numeric pinyin and English gloss.
 *
 *   GET /api/hsk/search?q=hello&limit=20
 *
 * Linear scan over 10,940 words is fine; it costs microseconds and avoids
 * maintaining a search index for a dataset this small.
 */
export const revalidate = 3600;

export function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
  const limitRaw = Number(req.nextUrl.searchParams.get("limit") ?? "20");
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 100) : 20;

  if (q.length === 0) {
    return NextResponse.json({ query: q, count: 0, results: [] });
  }

  const results = searchWords(q, limit);
  return NextResponse.json(
    { query: q, count: results.length, results },
    {
      headers: {
        "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
      },
    },
  );
}
