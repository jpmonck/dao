"use client";

import { useEffect, useMemo, useState } from "react";

import type { HskBand } from "@/content/schema";
import { measureMilestones, readEvidence, standingOf } from "@/lib/atlas/evidence";
import { TRAILS } from "@/lib/atlas/trails";
import { readPracticeLog, weakTones } from "@/lib/drills/local-log";
import { readCompletedUnits } from "@/lib/hsk/local-progress";
import { readStoredPlacement } from "@/lib/placement/local";
import { composeAtlasPlan } from "@/lib/planner/atlas-plan";
import { composePlan } from "@/lib/planner/compose";
import { composeSession } from "@/lib/session/compose";
import { locateOnSpine } from "@/lib/session/spine";
import { recurringCharacters, readSpeakingSessions } from "@/lib/speaking/session-log";
import { readSpeakingRepairWarmup } from "@/lib/speaking/repair-store";
import { readWritingProgress } from "@/lib/writing/curriculum";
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
 *
 * The day is composed by `composeSession`, the same function `/today` runs
 * when it starts a session, so this preview and the real session cannot
 * disagree about which stages exist or how long each one takes.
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
  const [speakingFlaws, setSpeakingFlaws] = useState<ReturnType<typeof recurringCharacters>>([]);
  const [passed, setPassed] = useState<ReadonlySet<string>>(new Set());
  const [failed, setFailed] = useState<string[]>([]);
  const [repair, setRepair] = useState<ReturnType<typeof readSpeakingRepairWarmup>>(null);

  useEffect(() => {
    const placement = readStoredPlacement();
    if (placement) setBand(placement.band);
    const attempts = readPracticeLog();
    setWeak(weakTones(attempts));
    setCompleted(readCompletedUnits());
    setSpeakingFlaws(recurringCharacters(readSpeakingSessions()));
    setRepair(readSpeakingRepairWarmup());

    // Evidence the same way /today reads it: stored records plus whatever the
    // practice log and writing canvas currently support.
    const standing = standingOf([
      ...readEvidence(),
      ...measureMilestones(attempts, new Date(), readWritingProgress()),
    ]);
    setPassed(standing.passed);
    setFailed(standing.failed);
  }, []);

  const nextUnit = useMemo(() => {
    if (!unitsByBand) return nextUnitByBand[band] ?? null;
    return locateOnSpine({ unitsByBand, completed, floorBand: band }).unit;
  }, [band, completed, nextUnitByBand, unitsByBand]);

  const nextUnits = useMemo(() => {
    if (unitsByBand) {
      return locateOnSpine({ unitsByBand, completed, floorBand: band }).units;
    }
    return nextUnit ? [nextUnit] : [];
  }, [band, completed, nextUnit, unitsByBand]);

  const workBand = useMemo(() => {
    if (!unitsByBand) return band;
    return locateOnSpine({ unitsByBand, completed, floorBand: band }).band;
  }, [band, completed, unitsByBand]);

  const composed = useMemo(() => {
    const spine = composePlan({
      now: new Date(),
      band: workBand,
      nextUnit,
      nextUnits,
      dueCount,
      minutesAvailable,
      completedUnitCount: Math.max(completedUnitCount, completed.length),
      weakTones: weak,
      speakingFlaws,
    });
    const trail = TRAILS.find((entry) => entry.id === "hsk6") ?? TRAILS[0];
    const atlas = composeAtlasPlan({
      passed,
      goals: trail?.goals ?? [],
      minutesAvailable,
      dueCount,
      failed,
    });
    return composeSession({ spine, atlas, minutesAvailable, repair });
  }, [
    completed,
    completedUnitCount,
    dueCount,
    failed,
    minutesAvailable,
    nextUnit,
    nextUnits,
    passed,
    repair,
    speakingFlaws,
    weak,
    workBand,
  ]);

  return <PlanList composed={composed} />;
}
