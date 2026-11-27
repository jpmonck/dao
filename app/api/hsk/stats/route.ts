import { NextResponse } from "next/server";

import { getSpineStats } from "@/lib/content/load";

/**
 * Spine totals and per-band breakdown.
 *
 * Public: the syllabus shape is not user data. Cached hard at the edge because
 * it only changes when the content packs are rebuilt.
 */
export const revalidate = 3600;

export function GET() {
  return NextResponse.json(getSpineStats(), {
    headers: {
      "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
