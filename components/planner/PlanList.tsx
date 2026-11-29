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
      <div className="rounded-panel border border-dashed p-6 text-center">
        <p className="text-sm text-text-muted">{plan.summary}</p>
        <Link
          href="/hsk"
          className="mt-3 inline-flex items-center rounded-chip bg-brand px-4 py-2 text-sm font-medium text-brand-contrast transition-colors hover:bg-brand/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
        >
          Choose a band
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-text-muted">{plan.summary}</p>

      {plan.warning ? (
        <p className="rounded-chip border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-warning">
          {plan.warning}
        </p>
      ) : null}

      <ol className="space-y-2">
        {plan.blocks.map((block, index) => (
          <li key={block.id}>
            <div
              className={cn(
                "flex flex-col gap-1 rounded-panel border bg-surface p-4 sm:flex-row sm:items-center sm:justify-between",
                block.required && "border-l border-l-brand",
              )}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-surface text-xs font-semibold text-text">
                    {index + 1}
                  </span>
                  <span className="text-xs font-medium uppercase tracking-wide text-text-muted">
                    {KIND_LABEL[block.kind]}
                  </span>
                  <span className="text-xs text-text-muted">{block.minutes} min</span>
                  {block.required ? (
                    <span className="rounded-chip bg-brand/10 px-1.5 py-0.5 text-[11px] font-medium text-brand">
                      Required
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 text-base font-medium">{block.title}</p>
                <p className="mt-0.5 text-sm text-text-muted">{block.reason}</p>
              </div>

              {block.href ? (
                <Link
                  href={block.href}
                  className="mt-2 inline-flex shrink-0 items-center gap-1 rounded-chip border px-3 py-1.5 text-sm font-medium transition-colors hover:bg-background focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring sm:mt-0"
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

      <p className="text-xs text-text-muted">
        {plan.totalMinutes} of {plan.budgetMinutes} minutes planned.
      </p>
    </div>
  );
}
