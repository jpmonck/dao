import { NextResponse } from "next/server";

import { getGrammarForUnit, getUnit, getWordsForUnit } from "@/lib/content/load";

/**
 * One unit with its words and grammar points.
 *
 *   GET /api/hsk/units/hsk1-u001
 */
export const revalidate = 3600;

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ unitId: string }> },
) {
  const { unitId } = await params;
  const unit = getUnit(unitId);
  if (!unit) {
    return NextResponse.json({ error: `Unknown unit '${unitId}'` }, { status: 404 });
  }

  return NextResponse.json(
    {
      unit,
      words: getWordsForUnit(unitId),
      grammar: getGrammarForUnit(unitId),
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
      },
    },
  );
}
