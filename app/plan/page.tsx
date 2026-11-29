import type { Metadata } from "next";
import Link from "next/link";

import { MainNav } from "@/components/layout/main-nav";
import { AtlasDay } from "@/components/planner/AtlasDay";
import { GuestPlan } from "@/components/planner/GuestPlan";
import { ShapeDay } from "@/components/planner/ShapeDay";
import type { TodayPlanUnit } from "@/components/planner/TodayPlan";
import { HSK_BANDS, type HskBand } from "@/content/schema";
import { getUnits } from "@/lib/content/load";
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: "Planning | Dao",
  description:
    "Why today looks the way it does: the spine plan, the atlas frontier and the shape you committed to. Start the session when you are ready.",
};

export default function PlanPage() {
  const nextUnitByBand: Record<number, TodayPlanUnit | null> = {};
  const unitsByBand: Record<number, TodayPlanUnit[]> = {};
  for (const band of HSK_BANDS) {
    const units = getUnits(band).map((unit) => ({
      id: unit.id,
      title: unit.title,
      targetMinutes: unit.targetMinutes,
      band: unit.band as HskBand,
    }));
    unitsByBand[band] = units;
    nextUnitByBand[band] = units[0] ?? null;
  }

  return (
    <main className={`min-h-screen bg-background text-foreground ${displaySerif.variable}`}>
      <MainNav />
      <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <header className="max-w-2xl space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Account-free
          </p>
          <h1 className="font-display text-display">Planning</h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            This is the view that explains the day: the spine plan, the atlas
            frontier and the shape you committed to, each block with its reason.
            The session itself lives on one screen, with a beginning and an end.
          </p>
          <div className="flex flex-wrap gap-2 pt-2">
            <Link
              href="/today"
              className="rounded-chip bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
            >
              Start today&apos;s session
            </Link>
          </div>
        </header>

        <section aria-labelledby="plan-heading" className="mt-8">
          <h2 id="plan-heading" className="sr-only">
            Today&apos;s plan
          </h2>
          <GuestPlan
            dueCount={0}
            completedUnitCount={0}
            defaultBand={1}
            nextUnitByBand={nextUnitByBand}
            unitsByBand={unitsByBand}
          />
        </section>

        <section aria-labelledby="atlas-day-heading" className="mt-12">
          <h2 id="atlas-day-heading" className="text-lg font-semibold">
            Or let the graph decide
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            The plan above walks the HSK spine. This one walks the atlas: pick a
            trail, and it schedules the milestone that unblocks the most, in the
            domain that is furthest behind. Tell it something failed and it
            answers with the cause instead of more of the same.
          </p>
          <div className="mt-4 rounded-panel border border-border bg-card p-4">
            <AtlasDay />
          </div>
        </section>

        <section aria-labelledby="shape-heading" className="mt-10">
          <h2 id="shape-heading" className="text-lg font-semibold">
            Or commit to a shape
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Minutes today is a mood. A shape is a decision: how much you will do
            every week, for how long, and what that implies for the calendar. It
            is the same evidence, scheduled at a different volume. Eight hours a
            day is available here — it composes four sittings with real breaks,
            because one eight-hour block does not work.
          </p>
          <div className="mt-4 rounded-panel border border-border bg-card p-4">
            <ShapeDay
              nextUnit={
                nextUnitByBand[1]
                  ? { id: nextUnitByBand[1]!.id, title: nextUnitByBand[1]!.title }
                  : null
              }
            />
          </div>
        </section>

        <section className="mt-8 rounded-panel border border-dashed border-border p-4 text-sm text-muted-foreground">
          <p>
            Review is FSRS-scheduled in this browser, so due cards appear here
            once you have started a queue.{" "}
            <Link href="/review" className="font-medium text-primary underline underline-offset-4">
              Open review
            </Link>
            . Everything — review, the next lesson, tone repair and speaking —
            works from local evidence.{" "}
            <Link href="/placement" className="font-medium text-primary underline underline-offset-4">
              Take the placement ladder
            </Link>{" "}
            to aim the lesson at the right band.
          </p>
        </section>

        <nav aria-label="Related pages" className="mt-6 flex flex-wrap gap-2 text-sm">
          <Link href="/hsk" className="rounded-chip border border-border px-3 py-1.5 font-medium hover:bg-secondary">
            Browse the spine
          </Link>
          <Link href="/drills" className="rounded-chip border border-border px-3 py-1.5 font-medium hover:bg-secondary">
            All drills
          </Link>
          <Link href="/exam" className="rounded-chip border border-border px-3 py-1.5 font-medium hover:bg-secondary">
            Sit a practice paper
          </Link>
          <Link href="/progress" className="rounded-chip border border-border px-3 py-1.5 font-medium hover:bg-secondary">
            Your evidence
          </Link>
          <Link href="/roadmap" className="rounded-chip border border-border px-3 py-1.5 font-medium hover:bg-secondary">
            The ninety-day arc
          </Link>
        </nav>
      </div>
    </main>
  );
}
