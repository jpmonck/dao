"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import {
  measureMilestones,
  readEvidence,
  recordEvidence,
  resolveEvidence,
  standingOf,
  type EvidenceRecord,
  type EvidenceStatus,
} from "@/lib/atlas/evidence";
import { DOMAIN_LABEL } from "@/lib/atlas/graph";
import { MILESTONES } from "@/lib/atlas/milestones";
import { TRAILS } from "@/lib/atlas/trails";
import { readPracticeLog } from "@/lib/drills/local-log";
import { composeAtlasPlan } from "@/lib/planner/atlas-plan";
import { dueLocalReviewCards, readLocalReviewCards } from "@/lib/review/local";

const SLOT_STYLES: Record<string, string> = {
  review: "border-sky-500/40 bg-sky-500/10 dark:border-sky-400/40",
  repair: "border-amber-500/50 bg-amber-500/10 dark:border-amber-400/40",
  primary: "border-emerald-500/40 bg-emerald-500/10 dark:border-emerald-400/40",
  breadth: "border-fuchsia-500/40 bg-fuchsia-500/10 dark:border-fuchsia-400/40",
};

const SLOT_LABEL: Record<string, string> = {
  review: "Retrieval",
  repair: "Repair",
  primary: "Today's milestone",
  breadth: "Second domain",
};

const BUDGETS = [10, 25, 45, 60, 90, 120] as const;

/**
 * The atlas plan, account-free.
 *
 * Evidence comes from this browser, the goal comes from the trail the learner
 * picks, and the shape of the day is composed by `composeAtlasPlan`. What this
 * component adds is the half the graph was missing: a way for a milestone to
 * clear, and an honest label on where that judgement came from.
 */
export function AtlasDay() {
  const [trailId, setTrailId] = useState<string>("hsk6");
  const [minutes, setMinutes] = useState<number>(25);
  const [dueCount, setDueCount] = useState(0);
  const [records, setRecords] = useState<EvidenceRecord[]>([]);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    setDueCount(dueLocalReviewCards(readLocalReviewCards()).length);
    setRecords(readEvidence());
  }, []);

  const standing = useMemo(() => standingOf(records), [records]);
  const trail = TRAILS.find((entry) => entry.id === trailId) ?? TRAILS[1];

  const plan = useMemo(
    () =>
      composeAtlasPlan({
        passed: standing.passed,
        goals: trail.goals,
        minutesAvailable: minutes,
        dueCount,
        failed: standing.failed,
      }),
    [standing, trail, minutes, dueCount],
  );

  const nextUp = plan.frontier.slice(0, 4);
  const approximateBlocks = plan.blocks.filter((block) => block.approximate);

  function mark(milestoneId: string, status: EvidenceStatus) {
    const title = MILESTONES.find((entry) => entry.id === milestoneId)?.title ?? milestoneId;
    setRecords(
      recordEvidence({
        milestoneId,
        status,
        source: "self",
        measurement:
          status === "passed"
            ? "Marked by the learner after doing it in today's session."
            : "The learner reported this was not doable yet.",
      }),
    );
    setNote(
      status === "passed"
        ? `Cleared: ${title}. Tomorrow unlocks whatever depended on it.`
        : `Not yet: ${title}. Tomorrow's plan goes to its cause rather than repeating it.`,
    );
  }

  /**
   * Pull evidence the drills already measured. Only changes are written, so
   * opening the page repeatedly does not fill the log with duplicates.
   */
  function checkDrills() {
    const proposals = measureMilestones(readPracticeLog());
    if (proposals.length === 0) {
      setNote("No drill has reached a decisive threshold yet. Keep going; this is not a verdict.");
      return;
    }

    const latest = resolveEvidence(records);
    const changed = proposals.filter((entry) => latest.get(entry.milestoneId)?.status !== entry.status);
    if (changed.length === 0) {
      setNote("Drill evidence already matches what the plan knows. Nothing new.");
      return;
    }

    let next = records;
    for (const entry of changed) next = recordEvidence(entry);
    setRecords(next);
    setNote(
      changed
        .map((entry) => `${entry.status === "passed" ? "Cleared" : "Flagged"}: ${entry.measurement}`)
        .join(" "),
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <fieldset className="min-w-0">
          <legend className="text-sm font-medium">Your trail</legend>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {TRAILS.map((option) => {
              const active = option.id === trail.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTrailId(option.id)}
                  className={
                    active
                      ? "rounded-full border border-primary bg-primary px-3 py-1 text-sm font-medium text-primary-foreground"
                      : "rounded-full border border-border px-3 py-1 text-sm font-medium hover:bg-secondary"
                  }
                >
                  {option.name}
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-sm font-medium">Minutes today</legend>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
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
          </div>
        </fieldset>
      </div>

      <p className="mt-4 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm leading-relaxed">
        <span className="font-medium">{plan.summary}</span>
        <span className="block text-muted-foreground">{trail.goal}</span>
        <span className="mt-1 block text-xs text-muted-foreground">
          {standing.cleared} of {standing.total} capabilities cleared in this browser.
          {standing.failed.length > 0
            ? ` ${standing.failed.length} open failure${standing.failed.length === 1 ? "" : "s"} driving repair.`
            : ""}
        </span>
      </p>

      {plan.warning ? (
        <p className="mt-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm leading-relaxed text-amber-800 dark:text-amber-300">
          {plan.warning}
        </p>
      ) : null}

      {note ? (
        <p className="mt-2 rounded-md border border-border bg-card px-3 py-2 text-xs leading-relaxed text-muted-foreground">
          {note}
        </p>
      ) : null}

      <ol className="mt-4 space-y-2">
        {plan.blocks.map((block) => (
          <li key={block.id} className={`rounded-lg border p-3 ${SLOT_STYLES[block.slot]}`}>
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="rounded-sm border border-current/30 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide opacity-80">
                {SLOT_LABEL[block.slot]}
              </span>
              {block.domain ? (
                <span className="text-[10px] font-medium uppercase tracking-wide opacity-70">
                  {DOMAIN_LABEL[block.domain]}
                </span>
              ) : null}
              <span className="ml-auto text-xs font-semibold tabular-nums">{block.minutes}′</span>
            </div>

            <p className="mt-1 text-sm font-medium">
              {block.href ? (
                <Link href={block.href} className="underline-offset-4 hover:underline">
                  {block.title}
                </Link>
              ) : (
                block.title
              )}
              {block.approximate ? (
                <span className="ml-2 rounded-sm border border-border px-1.5 py-0.5 text-[10px] font-normal uppercase tracking-wide text-muted-foreground">
                  provisional
                </span>
              ) : null}
            </p>

            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{block.reason}</p>

            {block.evidence ? (
              <p className="mt-1.5 border-t border-current/10 pt-1.5 text-xs leading-relaxed opacity-80">
                <span className="font-semibold uppercase tracking-wide">Clears it: </span>
                {block.evidence}
              </p>
            ) : null}

            {block.milestoneId ? (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => mark(block.milestoneId!, "passed")}
                  className="rounded-full border border-emerald-600/60 px-2.5 py-1 font-medium hover:bg-emerald-600 hover:text-white"
                >
                  I can do this
                </button>
                <button
                  type="button"
                  onClick={() => mark(block.milestoneId!, "failed")}
                  className="rounded-full border border-amber-600/60 px-2.5 py-1 font-medium hover:bg-amber-600 hover:text-white"
                >
                  Not yet
                </button>
                <span className="text-muted-foreground">self-reported</span>
              </div>
            ) : null}
          </li>
        ))}
      </ol>

      {approximateBlocks.length > 0 ? (
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
          Marked blocks have no purpose-built screen yet, so they link to the
          closest real one. {approximateBlocks.map((block) => block.title).join("; ")}.
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={checkDrills}
          className="rounded-md border border-border px-3 py-1.5 text-sm font-medium hover:bg-secondary"
        >
          Check drills for measured evidence
        </button>
        <span className="text-xs leading-relaxed text-muted-foreground">
          Reads tone, listening and grammar results from this browser. Only
          decisive results count; a near miss is not a failure.
        </span>
      </div>

      <details className="mt-4 rounded-md border border-border bg-card p-3">
        <summary className="cursor-pointer text-sm font-medium">
          Blocked on something that failed elsewhere
        </summary>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          A failure is evidence, and the planner answers it with the cause rather
          than with more of the same. Pick what went wrong.
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {MILESTONES.filter((milestone) => milestone.remediate.length > 0)
            .slice(0, 12)
            .map((milestone) => {
              const active = standing.failed.includes(milestone.id);
              return (
                <button
                  key={milestone.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => mark(milestone.id, active ? "passed" : "failed")}
                  className={
                    active
                      ? "rounded-full border border-amber-600 bg-amber-600 px-2.5 py-1 text-xs font-medium text-white"
                      : "rounded-full border border-border px-2.5 py-1 text-xs font-medium hover:bg-secondary"
                  }
                >
                  {milestone.title}
                </button>
              );
            })}
        </div>
      </details>

      {nextUp.length > 0 ? (
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Waiting behind the frontier
          </p>
          <ul className="mt-1.5 space-y-1">
            {nextUp.map((entry) => (
              <li key={entry.id} className="text-sm text-muted-foreground">
                <span className="font-medium text-foreground">{entry.title}</span>{" "}
                <span className="text-xs">
                  tier {entry.tier} · {DOMAIN_LABEL[entry.domain]}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <p className="mt-4 text-sm">
        <Link href="/atlas" className="font-medium text-primary underline underline-offset-4">
          See the whole graph, every trail, and every failure edge →
        </Link>
      </p>
    </div>
  );
}
