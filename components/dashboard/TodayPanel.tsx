import Link from "next/link";

import type { HskBand } from "@/content/schema";
import { getUnitSummaries } from "@/lib/content/load";

interface TodayPanelProps {
  /** Units the learner has finished, from hsk_lesson_sessions if available. */
  completedUnitIds?: string[];
  /** Cards due now, from hsk_item_progress if available. */
  dueCount?: number | null;
  /** Where the learner should start if there is no history yet. */
  startBand?: HskBand;
}

/**
 * "Today" module.
 *
 * Deliberately does one thing: names the next lesson and the review debt.
 * Anything that would need an unbuilt feature is shown as a plain link rather
 * than a fake progress bar.
 */
export function TodayPanel({
  completedUnitIds = [],
  dueCount = null,
  startBand = 1,
}: TodayPanelProps) {
  const done = new Set(completedUnitIds);
  const summaries = getUnitSummaries();

  const nextUnit =
    summaries.find((unit) => unit.band === startBand && !done.has(unit.id)) ??
    summaries.find((unit) => !done.has(unit.id)) ??
    summaries[0];

  const totalUnits = summaries.length;
  const completedCount = summaries.filter((unit) => done.has(unit.id)).length;

  if (!nextUnit) {
    return (
      <section className="rounded-xl border bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold">Today</h2>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
          The curriculum has not been generated in this environment. Run{" "}
          <code className="rounded bg-gray-100 px-1 py-0.5 text-xs dark:bg-slate-800">
            pnpm content:build
          </code>{" "}
          to create it.
        </p>
      </section>
    );
  }

  return (
    <section aria-labelledby="today-heading" className="space-y-4">
      <div className="flex items-baseline justify-between">
        <h2 id="today-heading" className="text-lg font-semibold">
          Today
        </h2>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          {completedCount} of {totalUnits} units finished
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <article className="flex flex-col justify-between rounded-xl border bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
              Next lesson
            </p>
            <h3 className="mt-1 text-base font-semibold">{nextUnit.title}</h3>
            <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{nextUnit.scenario}</p>
            <dl className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500 dark:text-gray-400">
              <div className="flex gap-1">
                <dt>Band</dt>
                <dd className="font-medium text-gray-700 dark:text-gray-200">
                  {nextUnit.band === 7 ? "HSK 7-9" : `HSK ${nextUnit.band}`}
                </dd>
              </div>
              <div className="flex gap-1">
                <dt>Words</dt>
                <dd className="font-medium text-gray-700 dark:text-gray-200">{nextUnit.wordCount}</dd>
              </div>
              <div className="flex gap-1">
                <dt>Length</dt>
                <dd className="font-medium text-gray-700 dark:text-gray-200">
                  {nextUnit.targetMinutes} min
                </dd>
              </div>
            </dl>
          </div>
          <Link
            href={`/hsk/unit/${nextUnit.id}`}
            className="mt-4 inline-flex w-fit items-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Start lesson
          </Link>
        </article>

        <article className="flex flex-col justify-between rounded-xl border bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
              Review
            </p>
            <h3 className="mt-1 text-base font-semibold">
              {dueCount === null
                ? "Reviews are not set up yet"
                : dueCount === 0
                  ? "Nothing due right now"
                  : `${dueCount} card${dueCount === 1 ? "" : "s"} due`}
            </h3>
            <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
              {dueCount === null
                ? "Finish a lesson and the words go into a spaced-repetition queue."
                : dueCount === 0
                  ? "The scheduler brings each word back just before you would forget it."
                  : "Short session. The scheduler decides what comes back, not you."}
            </p>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href="/review"
              className="inline-flex items-center rounded-lg border px-4 py-2 text-sm font-medium transition-colors hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              Open review
            </Link>
            <Link
              href="/hsk"
              className="inline-flex items-center rounded-lg px-4 py-2 text-sm font-medium text-gray-600 transition-colors hover:text-gray-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:text-gray-300 dark:hover:text-white"
            >
              Browse curriculum
            </Link>
          </div>
        </article>
      </div>
    </section>
  );
}
