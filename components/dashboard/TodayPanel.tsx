import Link from "next/link";

import type { HskBand } from "@/content/schema";
import { getUnitSummaries } from "@/lib/content/load";
import { composePlan } from "@/lib/planner/compose";
import { PlanList } from "@/components/planner/PlanList";

interface TodayPanelProps {
  /** Units the learner has finished, from hsk_lesson_sessions if available. */
  completedUnitIds?: string[];
  /** Cards due now, from hsk_item_progress if available. */
  dueCount?: number | null;
  /** Where the learner should start if there is no history yet. */
  startBand?: HskBand;
  /** Minutes the learner has today. */
  minutesAvailable?: number;
}

/**
 * "Today" module.
 *
 * The plan is composed by the rule-based planner, not by a model, and every
 * block carries the reason it is there. When the learner has no history the
 * plan is simply the first unit, which is honest rather than personalised.
 */
export function TodayPanel({
  completedUnitIds = [],
  dueCount = null,
  startBand = 1,
  minutesAvailable = 20,
}: TodayPanelProps) {
  const done = new Set(completedUnitIds);
  const summaries = getUnitSummaries();

  const nextUnit =
    summaries.find((unit) => unit.band === startBand && !done.has(unit.id)) ??
    summaries.find((unit) => !done.has(unit.id)) ??
    null;

  const totalUnits = summaries.length;
  const completedCount = summaries.filter((unit) => done.has(unit.id)).length;

  const plan = composePlan({
    now: new Date(),
    band: startBand,
    nextUnit: nextUnit
      ? {
          id: nextUnit.id,
          title: nextUnit.title,
          targetMinutes: nextUnit.targetMinutes,
          band: nextUnit.band as HskBand,
        }
      : null,
    dueCount: dueCount ?? 0,
    minutesAvailable,
    completedUnitCount: completedCount,
  });

  return (
    <section aria-labelledby="today-heading" className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="today-heading" className="text-lg font-semibold">
          Today
        </h2>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          {dueCount === null ? "Review queue not connected" : `${dueCount} due`} ·{" "}
          {completedCount} of {totalUnits} units finished
        </p>
      </div>

      <PlanList plan={plan} />

      {dueCount === null ? (
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Sign in and apply the spine migration to see review debt here.
        </p>
      ) : null}

      <nav aria-label="Practice shortcuts" className="flex flex-wrap gap-2 pt-1">
        <Link
          href="/pronounce"
          className="rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-slate-700 dark:hover:bg-slate-800"
        >
          Practise tones
        </Link>
        <Link
          href="/drills"
          className="rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-slate-700 dark:hover:bg-slate-800"
        >
          Drills
        </Link>
        <Link
          href="/placement"
          className="rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-slate-700 dark:hover:bg-slate-800"
        >
          Check my level
        </Link>
        <Link
          href="/tutors"
          className="rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-slate-700 dark:hover:bg-slate-800"
        >
          Book a tutor
        </Link>
      </nav>
    </section>
  );
}
