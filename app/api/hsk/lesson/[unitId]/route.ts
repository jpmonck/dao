import { NextResponse } from "next/server";

import { getLessonScript } from "@/lib/content/load";

/**
 * The generated audio lesson script for a unit.
 *
 *   GET /api/hsk/lesson/hsk1-u001            full script
 *   GET /api/hsk/lesson/hsk1-u001?meta=1     counts only, no timeline
 *
 * The timeline is the deliverable: segments are addressed by absolute
 * milliseconds so the client clock never has to infer state.
 */
export const revalidate = 3600;

export async function GET(
  req: Request,
  { params }: { params: Promise<{ unitId: string }> },
) {
  const { unitId } = await params;
  const lesson = getLessonScript(unitId);
  if (!lesson) {
    return NextResponse.json({ error: `Unknown unit '${unitId}'` }, { status: 404 });
  }

  const url = new URL(req.url);
  const metaOnly = url.searchParams.get("meta") === "1";

  const body = metaOnly
    ? {
        unitId,
        totalMs: lesson.script.totalMs,
        segments: lesson.script.segments.length,
        audioKeys: lesson.audioKeys.length,
        characterCount: lesson.characterCount,
        targets: lesson.script.targets.length,
      }
    : lesson.script;

  return NextResponse.json(body, {
    headers: {
      "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
