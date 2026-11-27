import { NextRequest, NextResponse } from "next/server";

import { composePlan } from "@/lib/planner/compose";
import type { HskBand } from "@/content/schema";
import { getUnitSummaries } from "@/lib/content/load";

/**
 * Today's plan.
 *
 *   GET /api/plan?minutes=20
 *   GET /api/plan?minutes=20&band=3
 *
 * Without a session there is no backlog and no memory, so the plan is the
 * honest anonymous version: review nothing, teach the next unit. With a session
 * cookie the caller should prefer the server page, which knows the real
 * backlog. Kept public so the marketing surface can show what a day looks like.
 */
export const dynamic = "force-dynamic";

export function GET(req: NextRequest) {
  const minutesRaw = Number(req.nextUrl.searchParams.get("minutes") ?? "20");
  const minutes = Number.isFinite(minutesRaw) ? minutesRaw : 20;

  const bandRaw = req.nextUrl.searchParams.get("band");
  const band = (bandRaw ? Math.min(Math.max(Number(bandRaw.replace(/[^0-9]/g, "").slice(0, 1) || 1), 1), 7) : 1) as HskBand;

  const units = getUnitSummaries(band);
  const next = units[0];

  const plan = composePlan({
    now: new Date(),
    band,
    nextUnit: next
      ? { id: next.id, title: next.title, targetMinutes: next.targetMinutes, band: next.band as HskBand }
      : null,
    dueCount: 0,
    minutesAvailable: minutes,
  });

  return NextResponse.json(plan, { headers: { "Cache-Control": "no-store" } });
}
