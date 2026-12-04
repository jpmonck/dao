"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { readUnitCompletionTimes } from "@/lib/session/unit-clock";
import { measurePace, paceSentence, type Pace } from "@/lib/roadmap/pace";

/**
 * The ninety-day comparison, on the page a learner opens to ask "how am I doing".
 *
 * `/roadmap` is deliberately date-free so its day numbers stay stable; this is
 * the dated half, which is only knowable once the browser holds completion
 * timestamps. It renders nothing until the clock has been read, because a
 * server render cannot see `localStorage` and a guess would mismatch on hydrate.
 */
export const NINETY_DAY_WINDOW = 90;

const STATUS_LABEL: Record<Pace["status"], string> = {
  "not-started": "Not started",
  "too-early": "Too early to call",
  ahead: "Ahead of the line",
  "on-pace": "Near the line",
  behind: "Behind the line",
  "window-closed": "Window closed",
};

function daysSince(first: number, now: number): number {
  const day = 24 * 60 * 60 * 1000;
  return Math.max(0, Math.floor((now - first) / day));
}

export function PaceAgainstNinetyDays({
  completedUnits,
  unitsTotal,
}: {
  completedUnits: number;
  unitsTotal: number;
}) {
  // Null until mount: the server cannot read the completion clock.
  const [elapsed, setElapsed] = useState<number | null>(null);

  useEffect(() => {
    if (completedUnits === 0) {
      setElapsed(0);
      return;
    }
    const times = readUnitCompletionTimes();
    const first = times.size > 0 ? Math.min(...times.values()) : null;
    setElapsed(first === null ? 0 : daysSince(first, Date.now()));
  }, [completedUnits]);

  if (elapsed === null) return null;

  const pace = measurePace({
    completedUnits,
    daysElapsed: elapsed,
    unitsTotal,
    windowDays: NINETY_DAY_WINDOW,
  });

  const tone =
    pace.status === "behind" || pace.status === "window-closed"
      ? "border-warning/40 bg-warning/5"
      : pace.status === "ahead"
        ? "border-primary/40 bg-primary/5"
        : "border-border";

  return (
    <section
      aria-labelledby="pace-heading"
      className={`mt-6 rounded-panel border p-5 ${tone}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="pace-heading" className="text-base font-semibold">
          Ninety days
        </h2>
        <Link
          href="/roadmap"
          className="text-sm font-medium text-primary underline underline-offset-4"
        >
          What ninety days buys
        </Link>
      </div>

      <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {STATUS_LABEL[pace.status]}
      </p>
      <p className="mt-2 text-base leading-relaxed text-foreground/85">
        {paceSentence(pace, NINETY_DAY_WINDOW)}
      </p>

      {pace.status !== "not-started" ? (
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">Day</dt>
            <dd className="mt-0.5 font-semibold tabular-nums">
              {pace.activeDays} / {NINETY_DAY_WINDOW}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">Line says</dt>
            <dd className="mt-0.5 font-semibold tabular-nums">{pace.expectedUnits}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">You have</dt>
            <dd className="mt-0.5 font-semibold tabular-nums">{pace.completedUnits}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">Pace needed</dt>
            <dd className="mt-0.5 font-semibold tabular-nums">
              {pace.requiredPerDay.toFixed(1)}/day
            </dd>
          </div>
        </dl>
      ) : null}
    </section>
  );
}
