"use client";

import { useEffect, useState } from "react";

import { TodayPlan, type TodayPlanProps } from "@/components/planner/TodayPlan";
import { dueLocalReviewCards, readLocalReviewCards } from "@/lib/review/local";

const BUDGETS = [10, 25, 45, 60] as const;

/**
 * The account-free plan. The only control is the thing the server cannot know:
 * how many minutes the learner actually has right now.
 */
export function GuestPlan(props: Omit<TodayPlanProps, "minutesAvailable">) {
  const [minutes, setMinutes] = useState<number>(25);
  const [dueCount, setDueCount] = useState(0);

  useEffect(() => {
    setDueCount(dueLocalReviewCards(readLocalReviewCards()).length);
  }, []);

  return (
    <div>
      <fieldset className="flex flex-wrap items-center gap-2">
        <legend className="sr-only">Minutes available today</legend>
        <span className="text-sm font-medium">Minutes today</span>
        {BUDGETS.map((budget) => {
          const active = budget === minutes;
          return (
            <button
              key={budget}
              type="button"
              aria-pressed={active}
              onClick={() => setMinutes(budget)}
              className={
                active
                  ? "rounded-full border border-primary bg-primary px-3 py-1 text-sm font-medium text-primary-foreground"
                  : "rounded-full border border-border px-3 py-1 text-sm font-medium hover:bg-secondary"
              }
            >
              {budget}
            </button>
          );
        })}
      </fieldset>

      <div className="mt-5">
        <TodayPlan {...props} minutesAvailable={minutes} dueCount={dueCount} />
      </div>
    </div>
  );
}
