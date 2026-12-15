"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import {
  measureMilestones,
  recordEvidence,
  resolveEvidence,
  standingOf,
  readEvidence,
  type EvidenceRecord,
} from "@/lib/atlas/evidence";
import { readPracticeLog } from "@/lib/drills/local-log";
import { readWritingProgress } from "@/lib/writing/curriculum";
import { DOMAIN_LABEL, TIER_DEFINITIONS, type Tier } from "@/lib/atlas/graph";
import { MILESTONES } from "@/lib/atlas/milestones";
import { frontierOf } from "@/lib/planner/atlas-plan";

/**
 * Where the learner actually is on the graph.
 *
 * Deliberately not a percentage of the course. The atlas is not a course: it is
 * 42 capabilities with dependencies, and "3 of 42" with five tier bars is the
 * honest version of progress. The frontier — what is available *now* — is more
 * useful than the total, so it gets the space.
 */
export function AtlasStanding() {
  const [records, setRecords] = useState<EvidenceRecord[] | null>(null);

  useEffect(() => {
    // Measure here as well as on Today and Plan, so the position shown is the
    // position the practice log supports rather than whatever another page
    // happened to write first. Only changes are appended, as everywhere else.
    let stored = readEvidence();
    const latestStatus = resolveEvidence(stored);
    for (const proposal of measureMilestones(readPracticeLog(), new Date(), readWritingProgress())) {
      if (latestStatus.get(proposal.milestoneId)?.status === proposal.status) continue;
      stored = recordEvidence(proposal);
    }
    setRecords(stored);
  }, []);

  const standing = useMemo(() => standingOf(records ?? []), [records]);

  const frontier = useMemo(() => {
    const outstanding = new Set(
      MILESTONES.filter((milestone) => !standing.passed.has(milestone.id)).map(
        (milestone) => milestone.id,
      ),
    );
    return frontierOf(MILESTONES, outstanding, standing.passed)
      .sort((left, right) => left.tier - right.tier)
      .slice(0, 3);
  }, [standing]);

  /**
   * The sentences the records carry, newest first. A cleared capability should be
   * able to show its working: "9 of 10 classical constructions" is evidence,
   * "grammar.formal" on its own is a claim. Self-reports are in the same list and
   * labelled as such, because hiding them would make the measured ones look like
   * more of the set than they are.
   */
  const latest = useMemo(() => {
    const resolved = resolveEvidence(records ?? []);
    const titles = new Map(MILESTONES.map((milestone) => [milestone.id, milestone.title]));
    return [...resolved.values()]
      .sort((left, right) => Date.parse(right.at) - Date.parse(left.at))
      .slice(0, 8)
      .map((record) => ({
        ...record,
        title: titles.get(record.milestoneId) ?? record.milestoneId,
      }));
  }, [records]);

  const tiers = useMemo(
    () =>
      TIER_DEFINITIONS.map((definition) => {
        const items = MILESTONES.filter((milestone) => milestone.tier === definition.tier);
        const cleared = items.filter((milestone) => standing.passed.has(milestone.id)).length;
        return { ...definition, total: items.length, cleared };
      }),
    [standing],
  );

  return (
    <section aria-labelledby="atlas-heading" className="mt-6 rounded-panel border border-border p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="atlas-heading" className="text-base font-semibold">
          Curriculum position
        </h2>
        <Link href="/atlas" className="text-sm font-medium text-primary underline underline-offset-4">
          Open the graph
        </Link>
      </div>

      <p className="mt-1 text-sm text-muted-foreground">
        {standing.cleared} of {standing.total} capabilities cleared in this browser.
        {standing.failed.length > 0
          ? ` ${standing.failed.length} open failure${standing.failed.length === 1 ? "" : "s"} — tomorrow's plan goes to their cause.`
          : " Nothing is marked failed."}
      </p>

      <div className="mt-4 space-y-2">
        {tiers.map((tier) => (
          <div key={tier.tier} className="flex items-center gap-3">
            <span className="w-28 shrink-0 text-xs font-medium">
              T{tier.tier} · {tier.name}
            </span>
            <div
              className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-secondary"
              role="img"
              aria-label={`${tier.cleared} of ${tier.total} tier ${tier.tier} capabilities`}
            >
              <div
                className="h-full rounded-full bg-primary"
                style={{
                  width: `${tier.total > 0 ? Math.round((tier.cleared / tier.total) * 100) : 0}%`,
                }}
              />
            </div>
            <span className="w-10 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
              {tier.cleared}/{tier.total}
            </span>
          </div>
        ))}
      </div>

      {frontier.length > 0 ? (
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Available now
          </p>
          <ul className="mt-1.5 space-y-1">
            {frontier.map((milestone) => (
              <li key={milestone.id} className="text-sm">
                <span className="font-medium">{milestone.title}</span>{" "}
                <span className="text-xs text-muted-foreground">
                  {DOMAIN_LABEL[milestone.domain]} · tier {milestone.tier as Tier}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {latest.length > 0 ? (
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            What was measured
          </p>
          <ul className="mt-1.5 space-y-2">
            {latest.map((record) => (
              <li key={`${record.milestoneId}-${record.at}`} className="border-l border-border pl-2">
                <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                  <span className="font-medium">{record.title}</span>
                  <span
                    className={
                      record.status === "passed"
                        ? "text-xs font-medium text-success"
                        : "text-xs font-medium text-destructive"
                    }
                  >
                    {record.status === "passed" ? "cleared" : "failed"}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {record.source === "self" ? "your own report" : `measured · ${record.source}`}
                  </span>
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">{record.measurement}</p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
        A capability clears when the evidence for it exists — a measured drill result
        where the app can measure one, otherwise your own report from a session. The
        plan on <Link href="/plan" className="underline underline-offset-4">Today</Link> reads
        this, so clearing something changes tomorrow.
      </p>
    </section>
  );
}
