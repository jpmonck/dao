import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { cn } from "@/lib/utils";
import type { ComposedSession } from "@/lib/session/compose";
import type { SessionStage } from "@/lib/session/model";

const KIND_LABEL: Record<SessionStage["kind"], string> = {
  review: "Review",
  lesson: "Lesson",
  drill: "Drill",
  tutor: "Speaking",
  immersion: "Immersion",
  break: "Break",
};

/**
 * One sentence a learner can read in a hurry, built from the stages that are
 * actually scheduled rather than from the planner's wish list.
 */
function summarise(composed: ComposedSession): string {
  const kinds = new Set(composed.stages.map((stage) => stage.kind));
  const parts: string[] = [];
  if (kinds.has("review")) parts.push("clear reviews");
  if (kinds.has("lesson")) parts.push("one lesson");
  if (kinds.has("tutor")) parts.push("speak");
  if (kinds.has("drill")) parts.push("a short drill");
  if (kinds.has("immersion")) parts.push("five minutes of input");
  const total = composed.stages.reduce((sum, stage) => sum + stage.minutes, 0);
  if (parts.length === 0) return "Nothing is scheduled yet.";
  return `${parts.join(", ")} in ${total} of ${composed.budgetMinutes} minutes.`;
}

/**
 * Renders the composed session.
 *
 * Each stage shows its reason, because a plan a learner cannot audit is just a
 * black box with extra steps. This is the same `composeSession` the Today
 * runner starts, so the plan page and the session screen cannot disagree about
 * what today contains.
 */
export function PlanList({ composed }: { composed: ComposedSession }) {
  const { stages, budgetMinutes, dropped } = composed;
  const totalMinutes = stages.reduce((sum, stage) => sum + stage.minutes, 0);

  if (stages.length === 0) {
    return (
      <div className="rounded-panel border border-dashed p-6 text-center">
        <p className="text-sm text-text-muted">{summarise(composed)}</p>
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
      <p className="text-sm text-text-muted">{summarise(composed)}</p>

      <ol className="space-y-2">
        {stages.map((stage, index) => (
          <li key={stage.id}>
            <div
              className={cn(
                "flex flex-col gap-1 rounded-panel border bg-surface p-4 sm:flex-row sm:items-center sm:justify-between",
                stage.required && "border-l border-l-brand",
              )}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-surface text-xs font-semibold text-text">
                    {index + 1}
                  </span>
                  <span className="text-xs font-medium uppercase tracking-wide text-text-muted">
                    {KIND_LABEL[stage.kind]}
                  </span>
                  <span className="text-xs text-text-muted">{stage.minutes} min</span>
                  {stage.required ? (
                    <span className="rounded-chip bg-brand/10 px-1.5 py-0.5 text-[11px] font-medium text-brand">
                      Required
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 text-base font-medium">{stage.title}</p>
                <p className="mt-0.5 text-sm text-text-muted">{stage.reason}</p>
              </div>

              <Link
                href={stage.href}
                className="mt-2 inline-flex shrink-0 items-center gap-1 rounded-chip border px-3 py-1.5 text-sm font-medium transition-colors hover:bg-background focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring sm:mt-0"
              >
                Open
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="sr-only">{stage.title}</span>
              </Link>
            </div>
          </li>
        ))}
      </ol>

      <p className="text-xs text-text-muted">
        {totalMinutes} of {budgetMinutes} minutes planned.
      </p>

      {dropped.length > 0 ? (
        <p className="text-xs leading-relaxed text-text-muted">
          Today is sized to the time you have. {dropped.length === 1 ? "One thing waits" : `${dropped.length} things wait`}{" "}
          for a day with more room — nothing is lost, it simply comes round again.
        </p>
      ) : null}
    </div>
  );
}
