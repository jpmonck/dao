"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { MainNav } from "@/components/layout/main-nav";
import { BAND_LABELS, type HskBand } from "@/content/schema";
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

export interface TodayViewProps {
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

const dayFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

function rowNumber(index: number): string {
  return String(index + 1).padStart(2, "0");
}

/**
 * Today, in the ink-and-paper language.
 *
 * Same runner as components/session/TodaySession — plan composition, local
 * placement, evidence watching and the end card are all unchanged — but the
 * shell is hairlines, numbered rows and a stats strip instead of cards. It
 * lives under components/study because this route owns the layout phase of the
 * design pass.
 */
export function TodayView({ unitsByBand, defaultBand }: TodayViewProps) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<SessionRecord | null>(null);
  const [band, setBand] = useState<HskBand>(defaultBand);
  const [budget, setBudget] = useState<number>(25);
  const [dueCount, setDueCount] = useState(0);
  const [unitsFinished, setUnitsFinished] = useState(0);
  const [weak, setWeak] = useState<Array<1 | 2 | 3 | 4>>([]);
  const [failed, setFailed] = useState<string | null>(null);
  const [streak, setStreak] = useState({ days: 0, atRisk: false, repaired: 0 });
  const [today, setToday] = useState<string>(() => localDate(new Date()));
  const [note, setNote] = useState<string | null>(null);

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
    setUnitsFinished(readCompletedUnits().length);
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

  const totalUnits = useMemo(
    () =>
      Object.values(unitsByBand).reduce((sum, units) => sum + units.length, 0),
    [unitsByBand],
  );

  const nextUnit = useMemo(() => {
    const completed = readCompletedUnits();
    const units = unitsByBand[band] ?? [];
    return units.find((unit) => !completed.includes(unit.id)) ?? units[0] ?? null;
  }, [band, unitsByBand]);

  /**
   * The first four unfinished units in syllabus order. The composer schedules
   * the first unconditionally and may pick up the rest only from genuine slack,
   * so a 45-minute session can move two units when the learner is fast while a
   * short one still shows a single lesson.
   */
  const nextUnits = useMemo(() => {
    const completed = readCompletedUnits();
    const units = unitsByBand[band] ?? [];
    const start = units.findIndex((unit) => !completed.includes(unit.id));
    if (start === -1) return nextUnit ? [nextUnit] : [];
    return units
      .slice(start)
      .filter((unit) => !completed.includes(unit.id))
      .slice(0, 4);
  }, [band, nextUnit, unitsByBand]);

  // Where the learner actually stands: the band's next unit, and the same unit
  // counted against the whole 175-unit spine.
  const bandUnits = unitsByBand[band] ?? [];
  const bandIndex = nextUnit
    ? bandUnits.findIndex((unit) => unit.id === nextUnit.id)
    : -1;
  const unitsBefore = useMemo(
    () =>
      Object.entries(unitsByBand)
        .filter(([entryBand]) => Number(entryBand) < band)
        .reduce((sum, [, units]) => sum + units.length, 0),
    [band, unitsByBand],
  );
  const curriculumPosition = bandIndex >= 0 ? unitsBefore + bandIndex + 1 : null;

  /** Compose without starting: the start screen shows the shape of the day. */
  const compose = useCallback(
    (minutes: number) => {
      const now = new Date();
      const spine = composePlan({
        now,
        band,
        nextUnit,
        nextUnits,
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
    [band, dueCount, nextUnit, nextUnits, weak],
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
        <div className="mx-auto w-full max-w-5xl px-4 py-12 sm:px-6">
          <div className="h-32 border-y border-border" />
          <p className="sr-only">Loading your session</p>
        </div>
      </>
    );
  }

  const progress = session ? progressOf(session) : null;
  const stage = session ? currentStage(session) : null;
  const finished = Boolean(session?.finishedAt);
  const heading = finished
    ? "That's today."
    : session
      ? "Today's session"
      : "Today's practice";
  const lede = finished
    ? "The session is recorded in this browser. Nothing was sent anywhere."
    : session
      ? "Close the tab and come back; it resumes where you left it."
      : "Retrieval first, then something new, then the day's practice. About twelve minutes at the short end.";
  const minutesToday = progress?.minutesDone ?? 0;

  return (
    <>
      <MainNav />
      <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
        <header>
          <p className="text-micro uppercase text-text-muted">
            Today
            <span aria-hidden="true" className="px-1.5 opacity-60">
              ·
            </span>
            <time dateTime={today}>{dayFormat.format(new Date(`${today}T12:00:00`))}</time>
          </p>
          <h1 className="mt-3 max-w-[20ch] font-display text-display text-text">
            {heading}
          </h1>
          <p className="mt-3 max-w-[64ch] text-lede leading-[1.6] text-text-muted">
            {lede}
          </p>
          <p className="mt-4 text-small text-text-muted">
            <span className="text-micro uppercase">Streak </span>
            {streak.days === 0 ? (
              <>No streak yet. Today would start one.</>
            ) : (
              <>
                <span
                  className={cn(
                    "tabular-nums",
                    streak.atRisk ? "text-warning" : "text-text",
                  )}
                >
                  {streak.days}-day
                </span>
                {streak.atRisk ? " · not earned yet today" : " · earned today"}
                {streak.repaired > 0 ? ` · ${streak.repaired} bridged` : ""}
              </>
            )}
          </p>
          {nextUnit ? (
            <p className="mt-1.5 text-small text-text-muted">
              <span className="text-micro uppercase">Next up </span>
              <Link
                href={`/hsk/unit/${nextUnit.id}`}
                className="text-text underline-offset-4 transition-colors duration-[160ms] hover:text-brand hover:underline"
              >
                {nextUnit.title}
              </Link>
              <span className="text-text-muted">
                {" "}
                · {BAND_LABELS[band]} · unit {bandIndex + 1} of{" "}
                {bandUnits.length}
                {curriculumPosition
                  ? ` · ${curriculumPosition} of ${totalUnits} in the curriculum`
                  : ""}
              </span>
            </p>
          ) : null}
        </header>

        {/* Three facts, one strip: minutes today / units finished / cards due. */}
        <dl className="mt-8 grid grid-cols-3 border-y border-border">
          <div className="py-4 pr-3 sm:pr-6">
            <dt className="text-micro uppercase text-text-muted">Minutes today</dt>
            <dd className="mt-1 text-h2 tabular-nums text-text">{minutesToday}</dd>
          </div>
          <div className="border-l border-border py-4 px-3 sm:px-6">
            <dt className="text-micro uppercase text-text-muted">Units finished</dt>
            <dd className="mt-1 text-h2 tabular-nums text-text">
              {unitsFinished}
              <span className="ml-1 text-small font-normal text-text-muted">
                / {totalUnits}
              </span>
            </dd>
          </div>
          <div className="border-l border-border py-4 pl-3 sm:pl-6">
            <dt className="text-micro uppercase text-text-muted">Cards due</dt>
            <dd className="mt-1 text-h2 tabular-nums text-text">{dueCount}</dd>
          </div>
        </dl>

        {/* --- Not started ------------------------------------------------- */}
        {!session && preview ? (
          <section aria-labelledby="plan-heading" className="mt-10">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-3">
              <h2
                id="plan-heading"
                className="text-h2 font-semibold text-text"
              >
                Today&rsquo;s plan
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-micro uppercase text-text-muted">
                  Minutes
                </span>
                {BUDGETS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={option === budget}
                    aria-label={`${option} minutes`}
                    onClick={() => setBudget(option)}
                    className={cn(
                      "min-w-9 rounded-sm border px-2.5 py-1 text-small tabular-nums transition-colors duration-[160ms]",
                      option === budget
                        ? "border-brand bg-brand text-brand-contrast"
                        : "border-border text-text hover:border-text",
                    )}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>
            <p className="mt-2 max-w-[64ch] text-body leading-[1.625] text-text-muted">
              {preview.stages.length} blocks, composed from what this browser
              already knows: placement, completed units, due cards and drill
              evidence.
            </p>

            <ol className="mt-6 border-t border-border">
              {preview.stages.map((entry, index) => (
                <li
                  key={entry.id}
                  className="border-b border-l-2 border-border border-l-transparent py-4 pl-4 transition-colors duration-[160ms] sm:pl-5"
                >
                  <div className="flex items-baseline gap-4">
                    <span className="text-micro uppercase text-text-muted tabular-nums">
                      {rowNumber(index)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-3 text-micro uppercase">
                        <span className="text-text-muted">
                          {KIND_LABEL[entry.kind]}
                        </span>
                        <span className="tabular-nums text-text-muted">
                          {entry.minutes} min
                        </span>
                      </div>
                      <p className="mt-1 text-body font-medium text-text">
                        {entry.title}
                      </p>
                      <p className="mt-1 max-w-[64ch] text-small leading-relaxed text-text-muted">
                        {entry.reason}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ol>

            {preview.dropped.length > 0 ? (
              <details className="mt-4 border-b border-border pb-4">
                <summary className="cursor-pointer text-small font-medium text-text">
                  {preview.dropped.length} block
                  {preview.dropped.length === 1 ? "" : "s"} did not fit
                </summary>
                <ul className="mt-2 space-y-1 text-small text-text-muted">
                  {preview.dropped.map((entry) => (
                    <li key={entry.title}>
                      <span className="font-medium text-text">
                        {entry.title}
                      </span>{" "}
                      — {entry.reason}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => start(budget)}
                className="rounded-sm bg-brand px-4 py-2 text-small font-semibold text-brand-contrast transition-opacity duration-[160ms] hover:opacity-90"
              >
                Start session
              </button>
              <button
                type="button"
                onClick={() => start(3, true)}
                className="rounded-sm border border-border px-3 py-2 text-small font-medium text-text transition-colors duration-[160ms] hover:border-text"
              >
                I only have two minutes
              </button>
            </div>
            <p className="mt-2 max-w-[64ch] text-small leading-relaxed text-text-muted">
              The two-minute version is one real thing — the cards due, or a
              tone round — so a busy day does not cost the streak.
            </p>
            {note ? (
              <p className="mt-3 max-w-[64ch] border-l-2 border-border pl-4 text-small text-text-muted">
                {note}
              </p>
            ) : null}
          </section>
        ) : null}

        {/* --- Running ----------------------------------------------------- */}
        {session && !finished && progress && stage ? (
          <section aria-labelledby="running-heading" className="mt-10">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
              <h2
                id="running-heading"
                className="text-h2 font-semibold text-text"
              >
                Today&rsquo;s plan
              </h2>
              <p className="text-micro uppercase text-text-muted tabular-nums">
                {progress.done} / {progress.total} done
              </p>
            </div>
            <div
              aria-hidden="true"
              className="mt-3 h-[2px] w-full bg-border"
            >
              <div
                className="h-full bg-brand"
                style={{
                  width: `${progress.total > 0 ? (progress.done / progress.total) * 100 : 0}%`,
                }}
              />
            </div>

            <ol className="mt-6 border-t border-border">
              {session.stages.map((entry, index) => {
                const record = session.completed.find(
                  (done) => done.id === entry.id,
                );
                const active = entry.id === stage.id;
                return (
                  <li
                    key={entry.id}
                    aria-current={active ? "step" : undefined}
                    className={cn(
                      "border-b border-l-2 border-border pl-4 transition-colors duration-[160ms]",
                      active ? "border-l-brand" : "border-l-transparent",
                      record?.outcome === "skipped" && "opacity-60",
                    )}
                  >
                    <div className="py-4">
                      <div className="flex items-baseline gap-4">
                        <span className="text-micro uppercase text-text-muted tabular-nums">
                          {rowNumber(index)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-x-3 text-micro uppercase">
                            <span
                              className={cn(
                                active ? "text-brand" : "text-text-muted",
                              )}
                            >
                              {KIND_LABEL[entry.kind]}
                            </span>
                            <span className="tabular-nums text-text-muted">
                              {entry.minutes} min
                            </span>
                            {entry.required ? (
                              <span className="text-text-muted">Required</span>
                            ) : null}
                            {record ? (
                              <span className="text-text-muted">
                                {record.outcome === "done" ? "Done" : "Skipped"}
                              </span>
                            ) : null}
                          </div>
                          <p
                            className={cn(
                              "mt-1 text-body font-medium",
                              record ? "text-text-muted" : "text-text",
                            )}
                          >
                            {entry.title}
                          </p>
                          <p className="mt-1 max-w-[64ch] text-small leading-relaxed text-text-muted">
                            {entry.reason}
                          </p>

                          {active ? (
                            <div className="mt-4">
                              <div className="flex flex-wrap items-center gap-2">
                                <Link
                                  href={entry.href}
                                  className="rounded-sm bg-brand px-4 py-2 text-small font-semibold text-brand-contrast transition-opacity duration-[160ms] hover:opacity-90"
                                >
                                  Open
                                </Link>
                                <button
                                  type="button"
                                  onClick={() => complete("done")}
                                  className="rounded-sm border border-border px-3 py-2 text-small font-medium text-text transition-colors duration-[160ms] hover:border-text"
                                >
                                  Mark done
                                </button>
                                <button
                                  type="button"
                                  onClick={() => complete("skipped")}
                                  className="rounded-sm px-3 py-2 text-small text-text-muted transition-colors duration-[160ms] hover:text-text"
                                >
                                  Skip this one
                                </button>
                              </div>
                              <p className="mt-2 max-w-[64ch] text-small text-text-muted">
                                {watchRule(stage)}
                              </p>
                            </div>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>

            {note ? (
              <p className="mt-3 max-w-[64ch] border-l-2 border-border pl-4 text-small text-text-muted">
                {note}
              </p>
            ) : null}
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

        <nav
          aria-label="Related pages"
          className="mt-10 flex flex-wrap gap-x-6 gap-y-2 border-t border-border pt-6 text-small"
        >
          <Link
            href="/plan"
            className="font-medium text-brand underline underline-offset-4 transition-colors duration-[160ms] hover:text-text"
          >
            Plan the week
          </Link>
          <Link
            href="/progress"
            className="font-medium text-brand underline underline-offset-4 transition-colors duration-[160ms] hover:text-text"
          >
            Your evidence
          </Link>
          <Link
            href="/hsk"
            className="font-medium text-brand underline underline-offset-4 transition-colors duration-[160ms] hover:text-text"
          >
            Browse the spine
          </Link>
        </nav>
      </div>
    </>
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
    <section
      aria-labelledby="end-heading"
      className="mt-10 border-t border-border pt-8"
    >
      <h2 id="end-heading" className="font-display text-display text-text">
        {card.headline}
      </h2>
      <dl className="mt-6 max-w-[64ch] space-y-5">
        <div>
          <dt className="text-micro uppercase text-text-muted">One win</dt>
          <dd className="mt-1 text-body leading-[1.625] text-text">{card.win}</dd>
        </div>
        {card.fix ? (
          <div>
            <dt className="text-micro uppercase text-text-muted">One fix</dt>
            <dd className="mt-1 text-body leading-[1.625] text-text">
              {card.fix}
            </dd>
          </div>
        ) : null}
        <div>
          <dt className="text-micro uppercase text-text-muted">Tomorrow</dt>
          <dd className="mt-1 text-body leading-[1.625] text-text">
            {card.tomorrow}
          </dd>
        </div>
      </dl>
      <p className="mt-5 max-w-[64ch] text-small leading-relaxed text-text-muted">
        {provenance.verified > 0
          ? `${provenance.verified} stage${provenance.verified === 1 ? "" : "s"} confirmed by their own record`
          : "No stage left its own record today"}
        {provenance.self > 0
          ? `, ${provenance.self} marked by you. A self-reported stage is not evidence, and this is where that shows.`
          : "."}
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={onRestart}
          className="rounded-sm border border-border px-3 py-1.5 text-small font-medium text-text transition-colors duration-[160ms] hover:border-text"
        >
          Do a bit more
        </button>
        <Link
          href="/progress"
          className="rounded-sm border border-border px-3 py-1.5 text-small font-medium text-text transition-colors duration-[160ms] hover:border-text"
        >
          See what changed
        </Link>
      </div>
    </section>
  );
}
