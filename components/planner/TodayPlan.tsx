"use client";

import { useEffect, useMemo, useState } from "react";

import type { HskBand } from "@/content/schema";
import { readPracticeLog, weakTones } from "@/lib/drills/local-log";
import { readCompletedUnits } from "@/lib/hsk/local-progress";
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
  /** Full unit order per band, so locally completed units can be skipped. */
  unitsByBand?: Record<number, TodayPlanUnit[]>;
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
  unitsByBand,
}: TodayPlanProps) {
  const [band, setBand] = useState<HskBand>(defaultBand);
  const [weak, setWeak] = useState<Array<1 | 2 | 3 | 4>>([]);
  const [completed, setCompleted] = useState<string[]>([]);

  useEffect(() => {
    const placement = readStoredPlacement();
    if (placement) setBand(placement.band);
    setWeak(weakTones(readPracticeLog()));
    setCompleted(readCompletedUnits());
  }, []);

  const nextUnit = useMemo(() => {
    if (!unitsByBand) return nextUnitByBand[band] ?? null;
    return (unitsByBand[band] ?? []).find((unit) => !completed.includes(unit.id)) ?? null;
  }, [band, completed, nextUnitByBand, unitsByBand]);

  const plan = useMemo(
    () =>
      composePlan({
        now: new Date(),
        band,
        nextUnit,
        dueCount,
        minutesAvailable,
        completedUnitCount: Math.max(completedUnitCount, completed.length),
        weakTones: weak,
      }),
    [band, completed, completedUnitCount, dueCount, minutesAvailable, nextUnit, weak],
  );

  return <PlanList plan={plan} />;
}
