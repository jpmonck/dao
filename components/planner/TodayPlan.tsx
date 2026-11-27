"use client";

import { useEffect, useMemo, useState } from "react";

import type { HskBand } from "@/content/schema";
import { readPracticeLog, weakTones } from "@/lib/drills/local-log";
import { readStoredPlacement } from "@/lib/placement/local";
import { composePlan } from "@/lib/planner/compose";
import { PlanList } from "@/components/planner/PlanList";

export interface TodayPlanUnit {
  id: string;
  title: string;
  targetMinutes: number;
  band: HskBand;
}

export interface TodayPlanProps {
  dueCount: number;
  minutesAvailable: number;
  completedUnitCount: number;
  /** Band the plan uses when there is no placement result. */
  defaultBand: HskBand;
  /** First unfinished unit per band, computed on the server. */
  nextUnitByBand: Record<number, TodayPlanUnit | null>;
}

/**
 * "Today" upgrades itself once the browser tells it where the learner placed.
 *
 * The server cannot read local storage, so the first paint is the honest
 * default (no placement → HSK 1). A placed learner sees their own band a moment
 * later rather than being sent back to unit 1 every morning.
 */
export function TodayPlan({
  dueCount,
  minutesAvailable,
  completedUnitCount,
  defaultBand,
  nextUnitByBand,
}: TodayPlanProps) {
  const [band, setBand] = useState<HskBand>(defaultBand);
  const [weak, setWeak] = useState<Array<1 | 2 | 3 | 4>>([]);

  useEffect(() => {
    const placement = readStoredPlacement();
    if (placement) setBand(placement.band);
    setWeak(weakTones(readPracticeLog()));
  }, []);

  const plan = useMemo(
    () =>
      composePlan({
        now: new Date(),
        band,
        nextUnit: nextUnitByBand[band] ?? null,
        dueCount,
        minutesAvailable,
        completedUnitCount,
        weakTones: weak,
      }),
    [band, completedUnitCount, dueCount, minutesAvailable, nextUnitByBand, weak],
  );

  return <PlanList plan={plan} />;
}
