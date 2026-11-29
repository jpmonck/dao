"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { MainNav } from "@/components/layout/main-nav";
import type { HskBand } from "@/content/schema";
import {
  measureMilestones,
  readEvidence,
  recordEvidence,
  resolveEvidence,
  standingOf,
  type EvidenceRecord,
} from "@/lib/atlas/evidence";
import { MILESTONES } from "@/lib/atlas/milestones";
import { TRAILS } from "@/lib/atlas/trails";
import { readPracticeLog, weakTones } from "@/lib/drills/local-log";
import { readCompletedUnits } from "@/lib/hsk/local-progress";
import { readStoredPlacement } from "@/lib/placement/local";
import { composeAtlasPlan } from "@/lib/planner/atlas-plan";
import { composePlan } from "@/lib/planner/compose";
import { composeFallback, composeSession, endCardOf } from "@/lib/session/compose";
import { inferStage, watchRule } from "@/lib/session/inference";
import {
  advance,
  attendanceOf,
  currentStage,
  localDate,
  progressOf,
  sinceOf,
  startSession,
  streakOf,
  verifiedCount,
  type SessionRecord,
  type StageOutcome,
} from "@/lib/session/model";
import { readState, saveCurrent, settle } from "@/lib/session/store";
import { dueLocalReviewCards, readLocalReviewCards } from "@/lib/review/local";
import { cn } from "@/lib/utils";

export interface TodayUnit {
  id: string;
  title: string;
  targetMinutes: number;
  band: HskBand;
}

export interface TodaySessionProps {
  /** First unit per band, in order. */
  unitsByBand: Record<number, TodayUnit[]>;
  defaultBand: HskBand;
}

const BUDGETS = [10, 25, 45] as const;

const KIND_LABEL: Record<string, string> = {
  review: "Retrieval",
  lesson: "Lesson",
  reading: "Reading",
  dictation: "Dictation",
  drill: "Practice",
  tutor: "Speaking",
  immersion: "Input",
  break: "Break",
};

/**
 * The runner.
 *
 * One screen with a beginning, a middle and an end. The plan is composed on the
 * client because every input to it — placement, completed units, due cards,
 * drill evidence — lives in this browser, and asking the server for it would
 * mean either an account or a lie.
 */
export function TodaySession({ unitsByBand, defaultBand }: TodaySessionProps) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<SessionRecord | null>(null);
  const [band, setBand] = useState<HskBand>(defaultBand);
  const [budget, setBudget] = useState<number>(25);
  const [dueCount, setDueCount] = useState(0);
  const [weak, setWeak] = useState<Array<1 | 2 | 3 | 4>>([]);
  const [failed, setFailed] = useState<string | null>(null);
  const [streak, setStreak] = useState({ days: 0, atRisk: false, repaired: 0 });
  const [today, setToday] = useState<string>(() => localDate(new Date()));
  const [note, setNote] = useState<string | null>(null);
  const startedRef = useRef(false);

  // Everything local is read once, on mount, after hydration. The server has no
  // access to any of it, so the first paint must not pretend otherwise.
  useEffect(() => {
    const now = new Date();
    const day = localDate(now);
    setToday(day);

    const placement = readStoredPlacement();
    if (placement) setBand(placement.band);

    const due = dueLocalReviewCards(readLocalReviewCards()).length;
    setDueCount(due);
    setWeak(weakTones(readPracticeLog()));

    // Pull measured drill evidence the same way the plan page does, so a
    // session and a plan never disagree about what is already cleared. Only
    // changes are written, so opening the page cannot flood the log.
    let records: EvidenceRecord[] = readEvidence();
    const proposals = measureMilestones(readPracticeLog());
    const latest = resolveEvidence(records);
    const changed = proposals.filter((entry) => latest.get(entry.milestoneId)?.status !== entry.status);
    for (const entry of changed) records = recordEvidence(entry);

    const standing = standingOf(records);
    const failing = standing.failed[0];
    if (failing) {
      setFailed(MILESTONES.find((entry) => entry.id === failing)?.title ?? failing);
    }

    const settled = settle(readState(), day);
    setSession(settled.current);
    setStreak(streakOf(attendanceOf(settled), day));
    setReady(true);
  }, []);

  const nextUnit = useMemo(() => {
    const completed = readCompletedUnits();
    const units = unitsByBand[band] ?? [];
    return units.find((unit) => !completed.includes(unit.id)) ?? units[0] ?? null;
  }, [band, unitsByBand]);

  /** Compose without starting: the start screen shows the shape of the day. */
  const compose = useCallback(
    (minutes: number) => {
      const now = new Date();
      const spine = composePlan({
        now,
        band,
        nextUnit,
        dueCount,
        minutesAvailable: minutes,
        weakTones: weak,
      });

      const standings = standingOf(readEvidence());
      const trail = TRAILS.find((entry) => entry.id === "hsk6") ?? TRAILS[0];
      const atlas = composeAtlasPlan({
        passed: standings.passed,
        goals: trail.goals,
        minutesAvailable: minutes,
        dueCount,
        failed: standings.failed,
      });

      return composeSession({ spine, atlas, minutesAvailable: minutes });
    },
    [band, dueCount, nextUnit, weak],
  );

  const preview = useMemo(() => (ready && !session ? compose(budget) : null), [budget, compose, ready, session]);

  const advancingRef = useRef<string | null>(null);

  /**
   * Watch the current stage for its own evidence.
   *
   * Every stage that matters records itself somewhere else in this browser, so
   * the runner checks on focus rather than trusting a button. The check is
   * cheap and idempotent; the ref stops two firing checks from advancing twice.
   */
  useEffect(() => {
    if (!session || session.finishedAt) return;
    const stage = currentStage(session);
    if (!stage) return;

    const since = sinceOf(session);
    const key = `${stage.id}:${session.completed.length}`;
    let cancelled = false;

    const check = () => {
      if (cancelled || advancingRef.current === key) return;
      const result = inferStage(stage, { since });
      if (!result.done) return;
      advancingRef.current = key;
      const next = advance(session, "done", new Date(), "evidence");
      const settled = saveCurrent(readState(), next);
      setSession(next);
      setStreak(streakOf(attendanceOf(settled), localDate(new Date())));
      setNote(`Checked off automatically — ${result.why}`);
    };

    check();
    const timer = window.setInterval(check, 15000);
    const onVisible = () => {
      if (!document.hidden) check();
    };
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [session]);

  function start(minutes: number, fallback = false) {
    const composed = fallback
      ? composeFallback({
          band,
          dueCount,
          minutesAvailable: 3,
          completedUnitCount: readCompletedUnits().length,
        })
      : compose(minutes);
    const record = startSession({
      stages: composed.stages,
      budgetMinutes: composed.budgetMinutes,
      fallback,
    });
    const settled = saveCurrent(readState(), record);
    setSession(record);
    setStreak(streakOf(attendanceOf(settled), localDate(new Date())));
    setNote(null);
  }

  function complete(outcome: StageOutcome) {
    if (!session) return;
    const next = advance(session, outcome);
    const settled = saveCurrent(readState(), next);
    setSession(next);
    setStreak(streakOf(attendanceOf(settled), localDate(new Date())));
  }

  if (!ready) {
    return (
      <>
        <MainNav />
        <div className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
          <div className="h-32 animate-pulse rounded-xl border border-border bg-muted/40" />
          <p className="sr-only">Loading your session</p>
        </div>
      </>
    );
  }

  const progress = session ? progressOf(session) : null;
  const stage = session ? currentStage(session) : null;
  const finished = Boolean(session?.finishedAt);

  return (
    <>
      <MainNav />
      <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div className="max-w-2xl space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-primary">Today</p>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
              {finished ? "Done for today" : session ? "In progress" : "One session, start to finish"}
            </h1>
            <p className="text-base leading-relaxed text-muted-foreground">
              {finished
                ? "The session is recorded in this browser. Nothing was sent anywhere."
                : session
                  ? "Close the tab and come back; it resumes where you left it."
                  : "Retrieval first, then something new, then the day's practice. About twelve minutes at the short end."}
            </p>
          </div>
          <StreakBadge streak={streak} today={today} />
        </header>

        {/* --- Not started ------------------------------------------------- */}
        {!session && preview ? (
          <section aria-labelledby="start-heading" className="mt-8">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium">Minutes today</span>
              {BUDGETS.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={option === budget}
                  onClick={() => setBudget(option)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-sm font-medium",
                    option === budget
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border hover:bg-secondary",
                  )}
                >
                  {option}
                </button>
              ))}
            </div>

            <h2 id="start-heading" className="mt-6 text-lg font-semibold">
              What today looks like
            </h2>
            <ol className="mt-3 space-y-2">
              {preview.stages.map((entry, index) => (
                <li key={entry.id} className="rounded-xl border border-border bg-card p-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-muted text-[11px] font-semibold">
                      {index + 1}
                    </span>
                    <span className="font-medium uppercase tracking-wide">{KIND_LABEL[entry.kind]}</span>
                    <span>{entry.minutes} min</span>
                  </div>
                  <p className="mt-1 text-sm font-medium">{entry.title}</p>
                  <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{entry.reason}</p>
                </li>
              ))}
            </ol>

            {preview.dropped.length > 0 ? (
              <details className="mt-3 rounded-lg border border-border bg-muted/30 p-3 text-sm">
                <summary className="cursor-pointer font-medium">
                  {preview.dropped.length} block{preview.dropped.length === 1 ? "" : "s"} did not fit
                </summary>
                <ul className="mt-2 space-y-1 text-muted-foreground">
                  {preview.dropped.map((entry) => (
                    <li key={entry.title}>
                      <span className="font-medium text-foreground">{entry.title}</span> — {entry.reason}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => start(budget)}
                className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
              >
                Start session
              </button>
              <button
                type="button"
                onClick={() => start(3, true)}
                className="rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-secondary"
              >
                I only have two minutes
              </button>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              The two-minute version is one real thing — the cards due, or a tone
              round — so a busy day does not cost the streak.
            </p>
            {note ? (
              <p className="mt-3 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
                {note}
              </p>
            ) : null}
          </section>
        ) : null}

        {/* --- Running ----------------------------------------------------- */}
        {session && !finished && progress && stage ? (
          <section aria-labelledby="stage-heading" className="mt-8">
            <div className="flex items-center gap-3">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                <div
                  className="h-full rounded-full bg-primary transition-[width]"
                  style={{ width: `${progress.total > 0 ? (progress.done / progress.total) * 100 : 0}%` }}
                />
              </div>
              <p className="shrink-0 text-sm tabular-nums text-muted-foreground">
                {progress.done} / {progress.total}
              </p>
            </div>

            <div className="mt-4 rounded-2xl border border-primary/40 bg-primary/5 p-5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="font-semibold uppercase tracking-wide text-primary">
                  {KIND_LABEL[stage.kind]}
                </span>
                <span>{stage.minutes} min</span>
                {stage.required ? (
                  <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[11px] font-medium text-primary">
                    Required
                  </span>
                ) : null}
              </div>
              <h2 id="stage-heading" className="mt-1 text-xl font-semibold">
                {stage.title}
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{stage.reason}</p>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Link
                  href={stage.href}
                  className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
                >
                  Open
                </Link>
                <button
                  type="button"
                  onClick={() => complete("done")}
                  className="rounded-lg border border-emerald-600/60 px-3 py-2 text-sm font-medium hover:bg-emerald-600 hover:text-white"
                >
                  Mark done
                </button>
                <button
                  type="button"
                  onClick={() => complete("skipped")}
                  className="rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-secondary"
                >
                  Skip this one
                </button>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                {watchRule(stage)}
              </p>
            </div>

            <ol className="mt-5 space-y-1.5">
              {session.stages.map((entry) => {
                const record = session.completed.find((done) => done.id === entry.id);
                const active = entry.id === stage.id;
                return (
                  <li
                    key={entry.id}
                    className={cn(
                      "flex items-center gap-2 rounded-lg border px-3 py-2 text-sm",
                      active ? "border-primary/40 bg-primary/5" : "border-border",
                      record?.outcome === "skipped" && "opacity-60",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[10px]",
                        record ? "border-emerald-600 bg-emerald-600 text-white" : "border-border",
                      )}
                    >
                      {record ? (record.outcome === "done" ? "✓" : "–") : ""}
                    </span>
                    <span className={cn("min-w-0 flex-1 truncate", record && "text-muted-foreground")}>
                      {entry.title}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">{entry.minutes}′</span>
                  </li>
                );
              })}
            </ol>

            {note ? <p className="mt-3 text-sm text-muted-foreground">{note}</p> : null}
          </section>
        ) : null}

        {/* --- End card ---------------------------------------------------- */}
        {session && finished ? (
          <EndCard
            session={session}
            streak={streak}
            failed={failed}
            weakTone={weak[0] ? String(weak[0]) : null}
            tomorrowTitle={compose(budget).stages[0]?.title ?? null}
            onRestart={() => {
              // A finished session stays on screen until the day rolls over;
              // starting again is a deliberate choice, not an accident.
              setSession(null);
              setNote("Today's session is recorded. Starting another is extra, not required.");
            }}
          />
        ) : null}

        <nav aria-label="Related pages" className="mt-10 flex flex-wrap gap-2 text-sm">
          <Link href="/plan" className="rounded-lg border border-border px-3 py-1.5 font-medium hover:bg-secondary">
            Plan the week
          </Link>
          <Link href="/progress" className="rounded-lg border border-border px-3 py-1.5 font-medium hover:bg-secondary">
            Your evidence
          </Link>
          <Link href="/hsk" className="rounded-lg border border-border px-3 py-1.5 font-medium hover:bg-secondary">
            Browse the spine
          </Link>
        </nav>
      </div>
    </>
  );
}

function StreakBadge({
  streak,
  today,
}: {
  streak: { days: number; atRisk: boolean; repaired: number };
  today: string;
}) {
  if (streak.days === 0) {
    return (
      <p className="rounded-lg border border-border px-3 py-1.5 text-xs text-muted-foreground">
        No streak yet · <time dateTime={today}>{today}</time>
      </p>
    );
  }

  return (
    <p
      className={cn(
        "rounded-lg border px-3 py-1.5 text-xs",
        streak.atRisk ? "border-amber-500/50 bg-amber-500/10 text-amber-800 dark:text-amber-300" : "border-border",
      )}
    >
      <span className="font-semibold tabular-nums">{streak.days}-day streak</span>
      {streak.atRisk ? " · not earned yet today" : ""}
      {streak.repaired > 0 ? ` · ${streak.repaired} bridged` : ""}
    </p>
  );
}

function EndCard({
  session,
  streak,
  failed,
  weakTone,
  tomorrowTitle,
  onRestart,
}: {
  session: SessionRecord;
  streak: { days: number; atRisk: boolean; repaired: number };
  failed: string | null;
  weakTone: string | null;
  /** What tomorrow would open with, composed from the evidence as it stands. */
  tomorrowTitle: string | null;
  onRestart: () => void;
}) {
  const progress = progressOf(session);
  const firstDone = session.stages.find((stage) =>
    session.completed.some((done) => done.id === stage.id && done.outcome === "done"),
  );
  const unfinished = session.stages.find(
    (stage) => !session.completed.some((done) => done.id === stage.id),
  );

  const provenance = verifiedCount(session);

  const card = endCardOf({
    done: progress.done,
    total: progress.total,
    minutes: progress.minutesDone,
    firstWinTitle: firstDone?.title ?? null,
    failed,
    weakTone,
    // An unfinished stage is the honest "next move"; when the day is complete,
    // tomorrow is re-composed from the evidence as it now stands.
    tomorrowTitle: unfinished?.title ?? tomorrowTitle,
    streakDays: streak.days,
    repaired: streak.repaired,
  });

  return (
    <section aria-labelledby="end-heading" className="mt-8">
      <div className="rounded-2xl border border-emerald-600/40 bg-emerald-500/5 p-5">
        <h2 id="end-heading" className="text-lg font-semibold">
          {card.headline}
        </h2>
        <dl className="mt-3 space-y-2 text-sm">
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">One win</dt>
            <dd className="mt-0.5 leading-relaxed">{card.win}</dd>
          </div>
          {card.fix ? (
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">One fix</dt>
              <dd className="mt-0.5 leading-relaxed">{card.fix}</dd>
            </div>
          ) : null}
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Tomorrow</dt>
            <dd className="mt-0.5 leading-relaxed">{card.tomorrow}</dd>
          </div>
        </dl>
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
          {provenance.verified > 0
            ? `${provenance.verified} stage${provenance.verified === 1 ? "" : "s"} confirmed by their own record`
            : "No stage left its own record today"}
          {provenance.self > 0
            ? `, ${provenance.self} marked by you. A self-reported stage is not evidence, and this is where that shows.`
            : "."}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onRestart}
            className="rounded-lg border border-border px-3 py-1.5 text-sm font-medium hover:bg-secondary"
          >
            Do a bit more
          </button>
          <Link
            href="/progress"
            className="rounded-lg border border-border px-3 py-1.5 text-sm font-medium hover:bg-secondary"
          >
            See what changed
          </Link>
        </div>
      </div>
    </section>
  );
}
