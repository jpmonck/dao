import { NextRequest, NextResponse } from "next/server";

import { HSK_BANDS, type HskBand } from "@/content/schema";
import { getUnitSummaries } from "@/lib/content/load";

/**
 * Unit list, optionally filtered by band.
 *
 *   GET /api/hsk/units?band=3        HSK 3 units
 *   GET /api/hsk/units               all 175 units
 *
 * Deliberately excludes full word payloads; use the lesson route for that.
 */
export const revalidate = 3600;

export function GET(req: NextRequest) {
  const bandParam = req.nextUrl.searchParams.get("band");

  if (bandParam !== null) {
    const band = Number(bandParam.replace(/[^0-9]/g, "").slice(0, 1)) as HskBand;
    if (!HSK_BANDS.includes(band)) {
      return NextResponse.json(
        { error: `Unknown band '${bandParam}'. Use 1-7, or 7-9 for the advanced band.` },
        { status: 400 },
      );
    }
    return json(getUnitSummaries(band));
  }

  return json(getUnitSummaries());
}

function json(body: unknown) {
  return NextResponse.json(body, {
    headers: {
      "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
