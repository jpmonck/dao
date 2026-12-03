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
 *   3. Production: the speaking block, scheduled right after the lesson so it
 *      uses the words just met. It sits before reading and dictation on
 *      purpose — those two are longer blocks that only make sense once a
 *      learner has finished a unit, and if they are offered the slack first
 *      they consume it, leaving the default day with no speaking at all.
 *   4. Targeted repair of a known weakness (tone, a specific confusion).
 *   5. Reading and dictation out of what is left.
 *
 * Speaking used to be last and needed eight spare minutes, which meant a
 * twenty-five-minute day never contained any. The north star is weekly speaking
 * minutes, so a default day that cannot contain production is not a default
 * day. The block is sized to what remains (three minutes at the floor, ten at
 * most) rather than dropped, because one exchange said aloud is still
 * production, while no exchange is the defect.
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
  /**
   * Characters the speech recogniser missed across two or more separate loops,
   * worst first, from `recurringCharacters` in `lib/speaking/session-log.ts`.
   *
   * This is a *production* signal and it is deliberately separate from
   * `weakTones`: a tone drill trains hearing a contrast, while these are
   * characters that did not come back as words when the learner said them. They
   * earn their own block only when they repeat, because one miss is a bad day.
   */
  speakingFlaws?: ReadonlyArray<{
    hanzi: string;
    sessions: number;
    tones: number[];
    unitId: string;
  }>;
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
/**
 * The lesson never takes more than this share of the day, so the rest of the
 * plan survives. The session composer applies the same cap; if the planner
 * promises a longer lesson than the composer schedules, the minutes it thinks
 * are spent never exist and speaking is dropped for arithmetic that is not
 * true. Keep the two caps equal.
 */
const LESSON_CAP_RATIO = 0.45;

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
    // lesson still introduces words, and the learner can resume. The cap is
    // the same share of the day the session composer uses, so the plan's
    // arithmetic is the one the learner actually lives through.
    const cap = Math.max(MIN_USEFUL_BLOCK, Math.floor(budget * LESSON_CAP_RATIO));
    const minutes = clamp(wanted, MIN_USEFUL_BLOCK, Math.max(Math.min(remaining, cap), MIN_USEFUL_BLOCK));
    const truncated = minutes < wanted;
    lessonTruncated = truncated;

    blocks.push({
      id: "lesson",
      kind: "lesson",
      title: nextUnit.title,
      reason: truncated
        ? `Next unit. The day is short, so this is a partial session: warm-up, ear training and the first chunks. You can resume where you stop.`
        : `Next unit in HSK ${nextUnit.band === 7 ? "7-9" : nextUnit.band}. ${minutes} minutes covers the whole lesson.`,
      minutes,
      href: `/hsk/unit/${nextUnit.id}`,
      required: false,
    });
    remaining -= minutes;
  }

  // --- 3. Speaking ---------------------------------------------------------
  // Immediately after the lesson, so the words are still fresh, and before
  // reading and dictation, which would otherwise consume the slack. The block
  // is sized to what is left rather than requiring eight spare minutes: a
  // shorter speaking block is still production, and production is the goal.
  if (remaining >= MIN_USEFUL_BLOCK && blocks.length > 0) {
    const minutes = roundMinutes(Math.min(10, remaining));
    // Characters the recogniser has now missed in more than one loop outrank the
    // next unit's scene: they are a measured production failure, and repeating a
    // line that did not come back as words is the only drill that addresses it.
    // The block is retargeted rather than added, so repairing speech never costs
    // the learner the day's new vocabulary.
    const flaw = (input.speakingFlaws ?? []).find((entry) => entry.sessions >= 2) ?? null;
    const focus = flaw?.unitId ?? input.nextUnit?.id ?? null;
    blocks.push({
      id: "tutor",
      kind: "tutor",
      title: flaw ? `Speak back: repair ${flaw.hanzi}` : "Speak back: the conversation loop",
      reason: flaw
        ? `The recogniser has missed ${flaw.hanzi} in ${flaw.sessions} separate loops, so this opens on the scene that produced it. That is a production repair, not a vocabulary mistake — say the lines again and the replay will show whether it moved.`
        : input.sessionsToday && input.sessionsToday > 0
          ? "You already studied today, so this is consolidation: say the lines again rather than meet new ones. Every first answer is recorded, and that record — not a page visit — is what moves the speaking milestone."
          : "Production is the step most learners skip. The loop says a line, you answer it without the text, and every first answer is recorded; that record, not a page visit, is what moves the speaking milestone.",
      minutes,
      // `unit` is where the learner actually is, and the loop uses it to order
      // this band's scenes by nearness instead of handing a first-week learner a
      // conversation from unit seventeen. It never narrows the pool, so a stale
      // value costs a less-apt opening scene rather than an empty loop.
      href: focus ? `/speaking?band=${input.band}&unit=${focus}` : `/speaking?band=${input.band}`,
      required: false,
    });
    remaining -= minutes;
  }

  // --- 4. Weakness repair --------------------------------------------------
  // A measured weakness outranks extra reading: it is the highest-return six
  // minutes in the plan, and it repeats something already known to be wrong.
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

  // --- 5. Reading ----------------------------------------------------------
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

  // --- 6. Dictation --------------------------------------------------------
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
  if (has("tutor")) parts.push("speak");
  if (has("drill")) parts.push("repair a tone");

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
    tutor: 2,
    reading: 3,
    dictation: 4,
    drill: 5,
    break: 6,
  };
  return [...blocks].sort((a, b) => rank[a.kind] - rank[b.kind]);
}
