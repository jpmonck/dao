/**
 * Daily session planner.
 *
 * This is the "director" role: it decides what today looks like, in order, and
 * says why. It is deliberately rule-based, not model-driven. A learner should
 * be able to read the plan and see the reason for each block; a hallucinated
 * plan is worse than a boring one.
 *
 * Budgeting is the whole job. Evidence-backed priorities, in order:
 *   1. Retrieval of items that are due. Skipping these is the only way to
 *      actually lose ground.
 *   2. New input at the learner's current level (the lesson).
 *   3. Targeted repair of a known weakness (tone, a specific confusion).
 *   4. Extra speaking time, which is the first thing to drop when time is short.
 *
 * Pure functions only: pass `now`, get a plan, no I/O.
 */

import type { HskBand } from "@/content/schema";

export type PlanBlockKind =
  | "review"
  | "lesson"
  | "reading"
  | "dictation"
  | "drill"
  | "tutor"
  | "break";

export interface PlanBlock {
  id: string;
  kind: PlanBlockKind;
  title: string;
  /** Why this block is in the plan. Shown to the learner verbatim. */
  reason: string;
  minutes: number;
  href: string | null;
  /** True when skipping this block costs retention rather than convenience. */
  required: boolean;
}

/** A unit the session could teach. Shared by `nextUnit` and `nextUnits`. */
export interface PlanLesson {
  id: string;
  title: string;
  targetMinutes: number;
  band: HskBand;
}

export interface PlanInput {
  now: Date;
  /** HSK band the learner is working through. */
  band: HskBand;
  /** Next unit to teach, if any. */
  nextUnit: PlanLesson | null;
  /**
   * Further units in syllabus order. The first one is `nextUnit`; the rest are
   * candidates for genuine slack later in a long session and never displace a
   * stage that is already planned. Omitted means a one-lesson day.
   */
  nextUnits?: ReadonlyArray<PlanLesson>;
  /** Cards due right now. */
  dueCount: number;
  /** New cards the scheduler is willing to introduce today. */
  newCardBudget?: number;
  /** Tones the learner most often misses, strongest first. */
  weakTones?: Array<0 | 1 | 2 | 3 | 4>;
  /** Minutes the learner says they have. */
  minutesAvailable: number;
  /** Units already completed. */
  completedUnitCount?: number;
  /** Whether the learner has done any session today. */
  sessionsToday?: number;
}

export interface SessionPlan {
  date: string;
  blocks: PlanBlock[];
  totalMinutes: number;
  budgetMinutes: number;
  /** One sentence a learner can read in a hurry. */
  summary: string;
  /** Honest note when the budget cannot cover the required work. */
  warning: string | null;
  /**
   * Units beyond the first, in syllabus order. They are not plan blocks: the
   * session composer may add them only when the day has real slack left, so
   * they can never shorten review, reading, dictation or speaking.
   */
  extraLessons: PlanLesson[];
}

const REVIEW_SECONDS_PER_CARD = 11;
const MIN_USEFUL_BLOCK = 3;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function roundMinutes(value: number): number {
  return Math.max(1, Math.round(value));
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

const TONE_NAME: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: "neutral tone",
  1: "first tone",
  2: "second tone",
  3: "third tone",
  4: "fourth tone",
};

/**
 * Compose today's plan.
 *
 * Ordering follows the priority list in the module comment. The review block is
 * sized by the real backlog and is never silently truncated to zero: if there
 * is more due than the budget allows, the plan says so instead of hiding it.
 */
export function composePlan(input: PlanInput): SessionPlan {
  const budget = clamp(Math.round(input.minutesAvailable), 5, 120);
  const blocks: PlanBlock[] = [];
  let remaining = budget;

  const newBudget = clamp(input.newCardBudget ?? 8, 0, 20);

  // `nextUnits` is the ordered list; `nextUnit` remains the single-unit shape
  // every existing caller uses. The first is the scheduled lesson, the rest are
  // candidates the session composer may pick up out of slack.
  const lessons: PlanLesson[] =
    input.nextUnits && input.nextUnits.length > 0
      ? [...input.nextUnits]
      : input.nextUnit
        ? [input.nextUnit]
        : [];
  const nextUnit = lessons[0] ?? null;

  // --- 0. First sounds -----------------------------------------------------
  // A learner with no history has nothing due and no weak tone to repair, so
  // without this the first day opens on new words. Tones are the one thing that
  // cannot be fixed later without touching every word learned in the meantime,
  // so day one starts on the four tones and nothing else competes with them.
  if (input.dueCount === 0 && !input.completedUnitCount && nextUnit) {
    const minutes = Math.min(6, Math.max(MIN_USEFUL_BLOCK, Math.floor(budget * 0.3)));
    blocks.push({
      id: "first-sounds",
      kind: "drill",
      title: "First sounds: the four tones",
      reason:
        "Nothing is due and nothing is weak yet, so there is nothing to repair — only something to install. Four tones on one syllable, before the first word: a tone learned wrong is paid for again on every word that contains it.",
      minutes,
      href: `/drills/tone/first?band=${input.band}`,
      required: true,
    });
    remaining -= minutes;
  }

  // --- 1. Review -----------------------------------------------------------
  if (input.dueCount > 0) {
    const fullMinutes = (input.dueCount * REVIEW_SECONDS_PER_CARD) / 60;
    // Reviews get up to 55% of the budget, but never less than one card.
    const cap = Math.max(budget * 0.55, REVIEW_SECONDS_PER_CARD / 60);
    const minutes = roundMinutes(Math.min(fullMinutes, cap));
    const covered = Math.min(
      input.dueCount,
      Math.floor((minutes * 60) / REVIEW_SECONDS_PER_CARD),
    );

    blocks.push({
      id: "review",
      kind: "review",
      title: `Review ${covered} card${covered === 1 ? "" : "s"}`,
      reason:
        covered < input.dueCount
          ? `You have ${input.dueCount} cards due. This clears ${covered}; the rest stay queued.`
          : `All ${input.dueCount} due cards. These are the only items you can actually lose today.`,
      minutes,
      href: "/review",
      required: true,
    });
    remaining -= minutes;
  }

  // --- 2. Lesson -----------------------------------------------------------
  let lessonTruncated = false;
  if (nextUnit && remaining >= MIN_USEFUL_BLOCK) {
    const wanted = nextUnit.targetMinutes;
    // If the lesson does not fit, cut it rather than dropping it: a partial
    // lesson still introduces words, and the learner can resume.
    const minutes = clamp(wanted, MIN_USEFUL_BLOCK, Math.max(remaining, MIN_USEFUL_BLOCK));
    const truncated = minutes < wanted;
    lessonTruncated = truncated;

    blocks.push({
      id: "lesson",
      kind: "lesson",
      title: nextUnit.title,
      reason: truncated
        ? `Next unit. You have ${remaining} minutes, so this is a partial session: warm-up, ear training and the first chunks.`
        : `Next unit in HSK ${nextUnit.band === 7 ? "7-9" : nextUnit.band}. ${minutes} minutes covers the whole lesson.`,
      minutes,
      href: `/hsk/unit/${nextUnit.id}`,
      required: false,
    });
    remaining -= minutes;
  }

  // --- 3. Reading ----------------------------------------------------------
  // Only after a unit has been completed: reading a graded text before any
  // characters have been taught is decoding practice dressed up as input.
  if (input.completedUnitCount && input.completedUnitCount > 0 && remaining >= MIN_USEFUL_BLOCK) {
    const minutes = roundMinutes(Math.min(10, remaining));
    blocks.push({
      id: "reading",
      kind: "reading",
      title: "Read something at your level",
      reason:
        "Reading text you already know 95% of is where vocabulary turns into speed. Picking the wrong level is why most reading practice fails, so the queue is measured, not rated.",
      minutes,
      href: `/read?band=${input.band}`,
      required: false,
    });
    remaining -= minutes;
  }

  // --- 4. Dictation --------------------------------------------------------
  if (input.completedUnitCount && input.completedUnitCount > 0 && remaining >= MIN_USEFUL_BLOCK) {
    const minutes = roundMinutes(Math.min(6, remaining));
    blocks.push({
      id: "dictation",
      kind: "dictation",
      title: "Dictation: three lines",
      reason:
        "Hearing a line and writing it is the only exercise that tells a listening problem apart from a spelling problem. Three lines is enough; it is dense.",
      minutes,
      href: `/drills/dictation?band=${input.band}`,
      required: false,
    });
    remaining -= minutes;
  }

  // --- 5. Weakness repair --------------------------------------------------
  const weakTone = input.weakTones?.[0];
  if (weakTone !== undefined && remaining >= MIN_USEFUL_BLOCK) {
    const minutes = roundMinutes(Math.min(6, remaining));
    blocks.push({
      id: "tone-drill",
      kind: "drill",
      title: `Tone drill: ${TONE_NAME[weakTone]}`,
      reason: `You miss ${TONE_NAME[weakTone]} more than any other. Six minutes of minimal pairs is the highest-return repair we have.`,
      minutes,
      href: `/drills/tone?band=${input.band}&focus=${weakTone}`,
      required: false,
    });
    remaining -= minutes;
  }

  // --- 6. Speaking ---------------------------------------------------------
  if (remaining >= 8 && blocks.length > 0) {
    const minutes = roundMinutes(Math.min(10, remaining));
    blocks.push({
      id: "tutor",
      kind: "tutor",
      title: "Tutor session",
      reason:
        input.sessionsToday && input.sessionsToday > 0
          ? "You already studied today. This is consolidation, so it is optional."
          : "Production is the step most learners skip. Use it on the words you just met.",
      minutes,
      href: "/tutors",
      required: false,
    });
    remaining -= minutes;
  }

  const totalMinutes = blocks.reduce((sum, block) => sum + block.minutes, 0);

  const warning =
    input.dueCount > 0 && totalMinutes > budget
      ? "Your review backlog is larger than today's time. Clear reviews before starting new units."
      : null;

  return {
    date: isoDate(input.now),
    blocks,
    totalMinutes,
    budgetMinutes: budget,
    summary: summarise(blocks, totalMinutes, budget, newBudget),
    warning,
    // A day that cannot finish its first lesson has no honest room for a
    // second one, so the candidates are not even offered to the composer.
    extraLessons: lessonTruncated ? [] : lessons.slice(1),
  };
}

function summarise(
  blocks: PlanBlock[],
  total: number,
  budget: number,
  newCards: number,
): string {
  if (blocks.length === 0) {
    return "Nothing to do today. Pick a band in the curriculum to start.";
  }
  const has = (kind: PlanBlockKind) => blocks.some((b) => b.kind === kind);
  const parts: string[] = [];
  if (has("review")) parts.push("clear reviews");
  if (has("lesson")) parts.push("one lesson");
  if (has("drill")) parts.push("repair a tone");
  if (has("tutor")) parts.push("speak");

  const over = total > budget ? ` (${total - budget} min over)` : "";
  return `${parts.join(", ")} in ${total} of ${budget} minutes${over}. New cards available today: ${newCards}.`;
}

/** Total required minutes, used to warn when the budget is unrealistic. */
export function requiredMinutes(plan: SessionPlan): number {
  return plan.blocks.filter((b) => b.required).reduce((sum, b) => sum + b.minutes, 0);
}

/** Re-order blocks without changing their content. Used for "review first" tests. */
export function sortByPriority(blocks: PlanBlock[]): PlanBlock[] {
  const rank: Record<PlanBlockKind, number> = {
    review: 0,
    lesson: 1,
    reading: 2,
    dictation: 3,
    drill: 4,
    tutor: 5,
    break: 6,
  };
  return [...blocks].sort((a, b) => rank[a.kind] - rank[b.kind]);
}
