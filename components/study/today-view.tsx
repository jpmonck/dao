"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { BAND_LABELS, type HskBand } from "@/content/bands";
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
import { readWritingProgress } from "@/lib/writing/curriculum";
import { recurringCharacters, readSpeakingSessions } from "@/lib/speaking/session-log";
import { readCompletedUnits } from "@/lib/hsk/local-progress";
import { readStoredPlacement } from "@/lib/placement/local";
import { composeAtlasPlan } from "@/lib/planner/atlas-plan";
import { composePlan } from "@/lib/planner/compose";
import { composeFallback, composeSession, endCardOf } from "@/lib/session/compose";
import { inferStage, watchRule } from "@/lib/session/inference";
import { sessionLede } from "@/lib/session/lede";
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
import { locateOnSpine, type SpinePosition } from "@/lib/session/spine";
import { readState, saveCurrent, settle } from "@/lib/session/store";
import { evidenceDays } from "@/lib/session/attendance";
import { measureToday } from "@/lib/session/today-measure";
import { readUnitCompletionTimes } from "@/lib/session/unit-clock";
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

/** `0` when there are none, so the caption never says "0 review cards and". */
function countPhrase(count: number, one: string, many: string): string | null {
  if (count <= 0) return null;
  return `${count} ${count === 1 ? one : many}`;
}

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
 * Format the date key, not a moment. `${date}T12:00:00Z` plus a UTC formatter
 * says the same thing in every runtime zone; pairing a UTC parse with a local
 * formatter (or the reverse) is what moves the date near the date line.
 */
const dayFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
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
  /**
   * Where the learner is on the spine.
   *
   * There is no stored "band": placement is a floor and `dao.units.v1` says
   * what is finished, so the working band is derived from those two facts. It
   * is held in state rather than recomputed every render so that finishing a
   * unit mid-session cannot move the unit under the learner: the position is
   * refreshed at Start and again when the session closes, never in between.
   */
  const [spine, setSpine] = useState<SpinePosition | null>(null);
  const [floorBand, setFloorBand] = useState<HskBand>(defaultBand);
  const [budget, setBudget] = useState<number>(25);
  const [dueCount, setDueCount] = useState(0);
  const [unitsFinished, setUnitsFinished] = useState(0);
  const [weak, setWeak] = useState<Array<1 | 2 | 3 | 4>>([]);
  /**
   * Characters the recogniser missed in two or more separate speaking loops.
   *
   * Read here rather than inside the planner because the loop's own store is a
   * browser log, and the planner is pure. Only a repeated miss reaches the plan:
   * one bad microphone day should not retarget tomorrow.
   */
  const [speakingFlaws, setSpeakingFlaws] = useState<
    ReturnType<typeof recurringCharacters>
  >([]);
  const [failed, setFailed] = useState<string | null>(null);
  const [streak, setStreak] = useState({ days: 0, atRisk: false, repaired: 0 });
  /**
   * The stores the day's measurement reads. Held in state rather than read
   * during render because they are browser-only, and because the strip has to
   * recompute when a stage completes without re-reading storage each time.
   */
  const [todayBase, setTodayBase] = useState<{
    attempts: ReadonlyArray<{ at: string }>;
    reviews: ReadonlyArray<{ lastReview: string | null }>;
    unitTimes: Map<string, number>;
  } | null>(null);
  /**
   * Local days with measured study outside `/today` (unit lessons, graded
   * drills, rated cards). Held in a ref: it is read when the streak is computed
   * and never needs to trigger a render of its own.
   */
  const evidenceDaySet = useRef<Set<string>>(new Set());
  /**
   * Null until the mount effect below reads the learner's clock. The server
   * runs this initialiser in its own zone too, so it must not compute a date.
   */
  const [today, setToday] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  /**
   * The stage a note is about, when it is about one.
   *
   * "Checked off automatically — 1 card graded in review" is a sentence about a
   * particular step. Rendered at the foot of the list it sat under whatever
   * step happened to be last, so a review note appeared beneath Speaking and
   * read as if the conversation had been marked done.
   */
  const [noteStage, setNoteStage] = useState<string | null>(null);
  /**
   * Whether the last write landed. Null until a write has been attempted; the
   * end-card sentence is only allowed to claim a record when this is true.
   */
  const [sessionSaved, setSessionSaved] = useState<boolean | null>(null);

  // Everything local is read once, on mount, after hydration. The server has no
  // access to any of it, so the first paint must not pretend otherwise.
  useEffect(() => {
    const now = new Date();
    const day = localDate(now);
    setToday(day);

    const placement = readStoredPlacement();
    const floor = placement?.band ?? defaultBand;
    setFloorBand(floor);

    // The first honest position: every unit already finished in this browser,
    // walked in syllabus order from the placement band.
    const completed = readCompletedUnits();
    setUnitsFinished(completed.length);
    setSpine(locateOnSpine({ unitsByBand, completed, floorBand: floor }));

    const due = dueLocalReviewCards(readLocalReviewCards()).length;
    setDueCount(due);

    // Read the evidence once and share it with both the streak and the day's
    // measurement: two reads of the same store could otherwise disagree.
    const attempts = readPracticeLog();
    const reviews = readLocalReviewCards().map((entry) => ({
      lastReview: entry.card.lastReview ? entry.card.lastReview.toISOString() : null,
    }));
    const unitTimes = readUnitCompletionTimes();
    setTodayBase({ attempts, reviews, unitTimes });

    setWeak(weakTones(attempts));
    setSpeakingFlaws(recurringCharacters(readSpeakingSessions()));

    // Days with real study, beyond the `/today` session itself. A learner who
    // does a unit lesson and clears due cards has attended; without this the
    // streak called that day empty and told them "No streak yet".
    evidenceDaySet.current = evidenceDays(
      {
        attempts,
        reviews,
        unitTimes: [...unitTimes.values()],
      },
      localDate,
    );

    // Pull measured drill evidence the same way the plan page does, so a
    // session and a plan never disagree about what is already cleared. Only
    // changes are written, so opening the page cannot flood the log.
    let records: EvidenceRecord[] = readEvidence();
    const proposals = measureMilestones(readPracticeLog(), new Date(), readWritingProgress());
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
    // A session read back from storage was, by definition, kept.
    if (settled.current) setSessionSaved(true);
    setStreak(streakOf(attendanceOf(settled), day, evidenceDaySet.current));
    setReady(true);
  }, []);

  const totalUnits = spine?.totalUnits ?? 0;
  /**
   * The next unfinished unit anywhere on the spine, and the next four in
   * syllabus order. Both cross bands: when a band is finished the next unit is
   * the next band's first, never a repeat and never null.
   */
  const nextUnit = spine?.unit ?? null;
  const nextUnits = spine?.units ?? [];
  /**
   * The band the work is in — never the placement band once a band is
   * finished. Every planner call below uses this one, so the composer and the
   * screen cannot disagree about which band today belongs to.
   */
  const band = spine?.band ?? defaultBand;
  const bandUnits = unitsByBand[band] ?? [];
  const bandIndex = spine?.bandIndex ?? -1;
  const curriculumPosition = spine?.curriculumPosition ?? null;

  /** Re-read the browser and recompute the position. Only ever called between sessions. */
  const refreshSpine = useCallback(() => {
    const completed = readCompletedUnits();
    setUnitsFinished(completed.length);
    setSpine(locateOnSpine({ unitsByBand, completed, floorBand }));
  }, [unitsByBand, floorBand]);

  /** Compose without starting: the start screen shows the shape of the day. */
  const composeFor = useCallback(
    (position: SpinePosition, minutes: number) => {
      const now = new Date();
      const spinePlan = composePlan({
        now,
        band: position.band,
        nextUnit: position.unit,
        nextUnits: position.units,
        dueCount,
        minutesAvailable: minutes,
        weakTones: weak,
        speakingFlaws,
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

      return composeSession({ spine: spinePlan, atlas, minutesAvailable: minutes });
    },
    [dueCount, weak, speakingFlaws],
  );

  const compose = useCallback(
    (minutes: number) => (spine ? composeFor(spine, minutes) : null),
    [composeFor, spine],
  );

  const preview = useMemo(
    () => (ready && !session ? compose(budget) : null),
    [budget, compose, ready, session],
  );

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
      const { state: settled, saved } = saveCurrent(readState(), next);
      setSession(next);
      setSessionSaved(saved);
      setStreak(streakOf(attendanceOf(settled), localDate(new Date()), evidenceDaySet.current));
      setNote(`Checked off automatically — ${result.why}`);
      setNoteStage(stage.id);
      // The session is over, so the band may move now. Never before: a band
      // that advanced mid-session would swap the unit under the live cursor.
      if (next.finishedAt) refreshSpine();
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
  }, [refreshSpine, session]);

  function start(minutes: number, fallback = false) {
    // A new session is the one moment the position is re-read. The learner may
    // have finished a unit since the page loaded, or finished a whole band.
    const completed = readCompletedUnits();
    const position = locateOnSpine({ unitsByBand, completed, floorBand });
    setSpine(position);
    setUnitsFinished(completed.length);

    const composed = fallback
      ? composeFallback({
          band: position.band,
          dueCount,
          minutesAvailable: 3,
          completedUnitCount: completed.length,
        })
      : composeFor(position, minutes);
    const record = startSession({
      stages: composed.stages,
      budgetMinutes: composed.budgetMinutes,
      fallback,
    });
    const { state: settled, saved } = saveCurrent(readState(), record);
    setSession(record);
    setSessionSaved(saved);
    setStreak(streakOf(attendanceOf(settled), localDate(new Date()), evidenceDaySet.current));
    setNote(null);
    setNoteStage(null);
  }

  function complete(outcome: StageOutcome) {
    if (!session) return;
    const next = advance(session, outcome);
    const { state: settled, saved } = saveCurrent(readState(), next);
    setSession(next);
    setSessionSaved(saved);
    setStreak(streakOf(attendanceOf(settled), localDate(new Date()), evidenceDaySet.current));
    if (next.finishedAt) refreshSpine();
  }

  if (!ready) {
    /*
     * The first paint is the page a crawler and a slow phone see, so it carries
     * the real title and one true sentence rather than an empty rule and the
     * word "Loading". The plan arrives a frame later, composed from storage
     * this render cannot read without splitting the markup in two.
     */
    return (
      <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
        <header aria-busy="true">
          <p className="text-micro uppercase text-text-muted">Today</p>
          <h1 className="mt-3 max-w-[20ch] font-display text-display text-text">
            Today&rsquo;s practice
          </h1>
          <p className="mt-3 max-w-[64ch] text-body leading-[1.625] text-text-muted">
            One session, composed from what this browser already knows:
            placement, completed units, due cards and drill evidence.
          </p>
        </header>
        <div className="mt-8 h-32 border-y border-border" aria-hidden="true" />
        <p className="sr-only" role="status">
          Loading your session
        </p>
      </div>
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
  const lede = sessionLede({
    finished,
    hasSession: Boolean(session),
    saved: sessionSaved,
  });

  /**
   * Today's work, from evidence rather than from the session alone.
   *
   * `progressOf(session).minutesDone` counts completed stages of the guided
   * session, which is why a learner who spent the evening on dictation and
   * review saw `0` next to a streak that said "earned today". The measurement
   * separates what has a real duration (declared lesson minutes, measured
   * stages) from what has none (drill answers, review cards).
   */
  const allUnits = Object.values(unitsByBand)
    .flat()
    .map((unit) => ({ id: unit.id, minutes: unit.targetMinutes }));
  const measure =
    today && todayBase
      ? measureToday({
          day: today,
          toLocalDay: localDate,
          stages: (session?.stages ?? []).map((entry) => ({
            id: entry.id,
            kind: entry.kind,
            minutes: entry.minutes,
          })),
          completed: (session?.completed ?? []).map((entry) => ({
            id: entry.id,
            at: entry.at,
            minutes: entry.minutes,
          })),
          units: allUnits,
          unitTimes: todayBase.unitTimes,
          attempts: todayBase.attempts,
          reviews: todayBase.reviews,
        })
      : null;

  const minutesToday = measure?.minutes ?? 0;
  const untimedToday = measure?.untimed ?? 0;
  // When nothing timed happened but real work did, the count is the honest
  // headline. Showing `0` next to a streak that says the day counted was the
  // contradiction this replaces.
  const showItems = minutesToday === 0 && untimedToday > 0;

  return (
    <>
      <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
        <header>
          <p className="text-micro uppercase text-text-muted">
            Today
            <span aria-hidden="true" className="px-1.5 opacity-60">
              ·
            </span>
            {today ? (
              <time dateTime={today}>
                {dayFormat.format(new Date(`${today}T12:00:00Z`))}
              </time>
            ) : null}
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
                className="text-text underline underline-offset-4 transition-colors duration-[160ms] hover:text-brand"
              >
                <span lang="zh-CN">{nextUnit.title}</span>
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
          {/*
            The hand-off. A finished band used to swap the unit silently (or
            not at all); this says what was finished and where the plan is now,
            so a Band 1 learner who sees HSK 2 material knows why.
          */}
          {spine?.completedBand ? (
            <p className="mt-1.5 max-w-[64ch] text-small leading-relaxed text-text-muted">
              <span className="text-micro uppercase">Band complete </span>
              You have completed {BAND_LABELS[spine.completedBand]}. The plan
              now works at {BAND_LABELS[band]}
              {nextUnit ? `, starting with ${nextUnit.title}.` : "."}
            </p>
          ) : null}
          {spine?.complete ? (
            <p className="mt-1.5 max-w-[64ch] text-small leading-relaxed text-text-muted">
              <span className="text-micro uppercase">Course complete </span>
              Every unit from HSK 1 to HSK 7 is marked complete in this browser.
              What is left is retention, speaking and the atlas — no new unit is
              being withheld from you.
            </p>
          ) : null}
        </header>

        {/* Three facts, one strip: what was done today / units finished / cards due. */}
        <dl className="mt-8 grid grid-cols-3 border-y border-border">
          <div className="py-4 pr-3 sm:pr-6">
            <dt className="text-micro uppercase text-text-muted">
              {showItems ? "Items today" : "Minutes today"}
            </dt>
            <dd className="mt-1 text-h2 tabular-nums text-text">
              {showItems ? untimedToday : minutesToday}
            </dd>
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
        {untimedToday > 0 ? (
          <p className="mt-3 text-small leading-relaxed text-text-muted">
            {(() => {
              const parts = [
                countPhrase(measure?.attempts ?? 0, "drill answer", "drill answers"),
                countPhrase(measure?.reviews ?? 0, "review card", "review cards"),
              ].filter((part): part is string => part !== null);
              const list =
                parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0];
              return showItems
                ? `${list} today. Nothing records how long a drill answer takes, so this counts what you did rather than guessing minutes.`
                : `${minutesToday} ${
                    minutesToday === 1 ? "minute" : "minutes"
                  } of lessons and session blocks, plus ${list}, which record no duration.`;
            })()}
          </p>
        ) : null}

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
                      "min-w-9 rounded-sm border px-2.5 py-1 text-small tabular-nums transition-colors duration-[160ms] pointer-coarse:min-h-11 pointer-coarse:min-w-11",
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
              /*
                The planner's arithmetic stays in the planner. What a learner
                needs to know is that a short day trims the session rather than
                costing them anything — not which block was one minute short.
                The reasons still exist in `preview.dropped` for the tests and
                for anyone reading the composer.
              */
              <p className="mt-4 max-w-[64ch] border-b border-border pb-4 text-small leading-relaxed text-text-muted">
                Today is sized to the time you have.{" "}
                {preview.dropped.length === 1
                  ? "One thing waits"
                  : `${preview.dropped.length} things wait`}{" "}
                for a day with more room — nothing is lost, it simply comes
                round again.
              </p>
            ) : null}

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => start(budget)}
                className="pointer-coarse:min-h-11 rounded-sm bg-brand px-4 py-2 text-small font-semibold text-brand-contrast transition-opacity duration-[160ms] hover:opacity-90"
              >
                Start session
              </button>
              <button
                type="button"
                onClick={() => start(3, true)}
                className="pointer-coarse:min-h-11 rounded-sm border border-border px-3 py-2 text-small font-medium text-text transition-colors duration-[160ms] hover:border-text"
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
                              {entry.kind === "tutor" && entry.href.startsWith("/speaking") ? (
                                <p className="mt-1 max-w-[64ch] text-small text-text-muted">
                                  Prefer a person-shaped practice?{" "}
                                  <Link
                                    href="/tutors"
                                    className="text-text underline underline-offset-4 transition-colors duration-[160ms] hover:text-brand"
                                  >
                                    Sit with a tutor instead
                                  </Link>
                                  .
                                </p>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    </div>
                    {note && noteStage === entry.id ? (
                      <p className="max-w-[64ch] border-l-2 border-border pb-4 pl-4 text-small text-text-muted">
                        {note}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ol>

            {note && noteStage === null ? (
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
            tomorrowTitle={compose(budget)?.stages[0]?.title ?? null}
            onRestart={() => {
              // A finished session stays on screen until the day rolls over;
              // starting again is a deliberate choice, not an accident. The
              // position is re-read so "a bit more" continues at whatever band
              // the finished session just unlocked.
              refreshSpine();
              setSession(null);
              setSessionSaved(null);
              setNote("Starting another session is extra, not required.");
              setNoteStage(null);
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
            Browse lessons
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
