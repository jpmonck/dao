import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { cn } from "@/lib/utils";
import type { PlanBlock, SessionPlan } from "@/lib/planner/compose";

const KIND_LABEL: Record<PlanBlock["kind"], string> = {
  review: "Review",
  lesson: "Lesson",
  reading: "Reading",
  dictation: "Dictation",
  drill: "Drill",
  tutor: "Speaking",
  break: "Break",
};

/**
 * Renders a session plan.
 *
 * Each block shows its reason, because a plan a learner cannot audit is just a
 * black box with extra steps.
 */
export function PlanList({ plan }: { plan: SessionPlan }) {
  if (plan.blocks.length === 0) {
    return (
      <div className="rounded-xl border border-dashed p-6 text-center">
        <p className="text-sm text-gray-600 dark:text-gray-400">{plan.summary}</p>
        <Link
          href="/hsk"
          className="mt-3 inline-flex items-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          Choose a band
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-600 dark:text-gray-400">{plan.summary}</p>

      {plan.warning ? (
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
          {plan.warning}
        </p>
      ) : null}

      <ol className="space-y-2">
        {plan.blocks.map((block, index) => (
          <li key={block.id}>
            <div
              className={cn(
                "flex flex-col gap-1 rounded-xl border bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900",
                block.required && "border-l-4 border-l-blue-600",
              )}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-gray-100 text-xs font-semibold text-gray-700 dark:bg-slate-800 dark:text-gray-200">
                    {index + 1}
                  </span>
                  <span className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
                    {KIND_LABEL[block.kind]}
                  </span>
                  <span className="text-xs text-gray-400 dark:text-gray-500">{block.minutes} min</span>
                  {block.required ? (
                    <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[11px] font-medium text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                      Required
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 text-base font-medium">{block.title}</p>
                <p className="mt-0.5 text-sm text-gray-600 dark:text-gray-400">{block.reason}</p>
              </div>

              {block.href ? (
                <Link
                  href={block.href}
                  className="mt-2 inline-flex shrink-0 items-center gap-1 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 sm:mt-0 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  Open
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="sr-only">{block.title}</span>
                </Link>
              ) : null}
            </div>
          </li>
        ))}
      </ol>

      <p className="text-xs text-gray-500 dark:text-gray-400">
        {plan.totalMinutes} of {plan.budgetMinutes} minutes planned.
      </p>
    </div>
  );
}
