/**
 * Study shapes.
 *
 * "How long until I'm fluent?" has no single answer because it is not a
 * property of Chinese — it is a property of how many hours a person actually
 * sustains. So instead of one plan we offer shapes: named, honest configurations
 * of daily minutes and weekly days, each with the composition that makes that
 * volume work, and each with the calendar cost spelled out.
 *
 * The two facts this module is built around:
 *
 * 1. **The lesson spine is only ~55 hours.** That is the entire deliberate
 *    lesson content of HSK 1-9 at its own target minutes. Anyone can finish it
 *    in a week at eight hours a day and still not be able to read a newspaper,
 *    because decoding lessons is not where fluency comes from. Every shape
 *    therefore spends most of its time on review, input and output, not on
 *    consuming lessons.
 *
 * 2. **Volume does not scale linearly, and massing it does not work.** Eight
 *    hours in one sitting is much worse than four sittings of two hours, and
 *    the ceiling on *deliberate* work is far below eight hours. Past roughly
 *    three hours of deliberate study a day, additional time is only productive
 *    as input (listening, reading, watching) and as output with feedback —
 *    lower-intensity modes that tolerate fatigue.
 *
 * The projection uses the widely cited FSI figure of ~2,200 class hours for
 * professional working proficiency in a Category IV language (Mandarin is IV).
 * That is class hours for a diplomat, so it is a rough target for "C1-ish", not
 * a promise. Every shape states how many years that implies.
 */

export type ShapeId = "spark" | "steady" | "serious" | "intensive" | "sabbatical";

export type SittingKind = "review" | "lesson" | "input" | "output" | "break";

export interface ShapeSplit {
  /** Retrieval of due cards. */
  review: number;
  /** New lessons from the spine. */
  lesson: number;
  /** Listening and reading at the right coverage. */
  input: number;
  /** Speaking, with correction. */
  output: number;
}

export interface StudyShape {
  id: ShapeId;
  name: string;
  tagline: string;
  /** Minutes of study per study-day, not counting breaks. */
  minutesPerDay: number;
  daysPerWeek: number;
  /** Separate sittings per day. Breaks are inserted inside long ones. */
  sittings: number;
  /**
   * How the study minutes are divided. Shares sum to 1.
   * Short shapes spend nearly everything on the deliberate core; long shapes
   * shift toward input because deliberate work does not extend that far.
   */
  split: ShapeSplit;
  /** Who this is honestly for. */
  forWhom: string;
  /** What will actually break first. Written to be discouraging when it should be. */
  honesty: string[];
}

/** FSI Category IV: ~2,200 class hours to professional working proficiency. */
export const HOURS_TO_PROFICIENCY = 2200;

/** The deliberate lesson spine, measured from the generated units. */
export const LESSON_SPINE_HOURS = 54.8;

export const STUDY_SHAPES: StudyShape[] = [
  {
    id: "spark",
    name: "Spark",
    tagline: "10 minutes, five days a week",
    minutesPerDay: 10,
    daysPerWeek: 5,
    sittings: 1,
    split: { review: 0.6, lesson: 0.3, input: 0.1, output: 0 },
    forWhom:
      "Someone who wants to stop forgetting and is not yet ready to commit to more. Better than nothing, and honestly labelled.",
    honesty: [
      "This holds ground. It does not build much new ground: the review load grows as you learn, and eventually it consumes the whole ten minutes.",
      "At this volume, fluency is measured in decades. That is not a reason to skip it — starting is the hard part — but nobody should expect the calendar to compress.",
    ],
  },
  {
    id: "steady",
    name: "Steady",
    tagline: "25 minutes, five days a week",
    minutesPerDay: 25,
    daysPerWeek: 5,
    sittings: 1,
    split: { review: 0.4, lesson: 0.3, input: 0.2, output: 0.1 },
    forWhom:
      "The default. A commute, a lunch break, or one focused block at the end of the day. Most people who succeed are doing roughly this.",
    honesty: [
      "Twenty-five minutes is enough to finish the entire lesson spine in about eight months, which is not the same as being good at Chinese.",
      "Speaking will lag badly unless you deliberately spend the output share. Reading and listening will run ahead of production, and that gap is normal.",
    ],
  },
  {
    id: "serious",
    name: "Serious",
    tagline: "60 minutes, five days a week",
    minutesPerDay: 60,
    daysPerWeek: 5,
    sittings: 1,
    split: { review: 0.25, lesson: 0.25, input: 0.3, output: 0.2 },
    forWhom:
      "Someone with a deadline: an exam, a move, a job that needs Chinese. Sustainable for a year or two; rarely for five.",
    honesty: [
      "One hour is enough that missed days start to hurt. The review queue does not forgive a week off, and the first session back is unpleasant.",
      "This is about the maximum that most working adults actually sustain without burning out, regardless of what they intended.",
    ],
  },
  {
    id: "intensive",
    name: "Intensive",
    tagline: "2.5 hours, six days a week",
    minutesPerDay: 150,
    daysPerWeek: 6,
    sittings: 2,
    split: { review: 0.15, lesson: 0.15, input: 0.4, output: 0.3 },
    forWhom:
      "A student, someone between jobs, or someone in a language programme. Comparable to a serious university course plus homework.",
    honesty: [
      "Split into two sittings. One 2.5-hour block feels productive and teaches less than two 75-minute ones.",
      "This is the volume where \u201cstudy\u201d stops meaning \u201clesson\u201d. Most of the gain now comes from input and output, and the lesson share shrinks on purpose.",
      "It cannot be sustained for years. Plan to do it for a defined stretch — one term, one year — not forever.",
    ],
  },
  {
    id: "sabbatical",
    name: "Sabbatical",
    tagline: "8 hours, six days a week — four sittings",
    minutesPerDay: 480,
    daysPerWeek: 6,
    sittings: 4,
    split: { review: 0.12, lesson: 0.13, input: 0.45, output: 0.3 },
    forWhom:
      "Someone who has cleared their life for this: no job, no other study, and a reason to be in China or in a full-time programme. This is the only shape that reaches real proficiency inside a year.",
    honesty: [
      "Never eight hours in one go. Four sittings of about two hours with real breaks; the deliberate study ceiling is far below eight, and the rest is input and output.",
      "This is a full-time job with no salary, and the failure mode is quitting entirely in week three rather than learning slowly. If you have not sustained two hours a day for a month, do not start here.",
      "The lesson spine runs out in about a week. After that this shape is almost entirely immersion, conversation and review — which is precisely what the intensive programmes in Beijing sell, minus the classmates and the accountability.",
      "Adherence is the real constraint. Most people who attempt this do not finish it, and the ones who do usually had external structure.",
    ],
  },
];

export function getShape(id: ShapeId): StudyShape {
  const shape = STUDY_SHAPES.find((entry) => entry.id === id);
  if (!shape) throw new Error(`Unknown study shape: ${id}`);
  return shape;
}

/** Study minutes in a week, not counting breaks. */
export function weeklyMinutes(shape: StudyShape): number {
  return shape.minutesPerDay * shape.daysPerWeek;
}

/** Study hours in a year at this shape's schedule. */
export function yearlyHours(shape: StudyShape): number {
  return (weeklyMinutes(shape) * 52) / 60;
}

/** Calendar years to the FSI proficiency ballpark. */
export function yearsToProficiency(shape: StudyShape): number {
  return HOURS_TO_PROFICIENCY / yearlyHours(shape);
}

/** Calendar weeks to finish the whole lesson spine at this shape's lesson share. */
export function weeksToFinishSpine(shape: StudyShape): number {
  const lessonMinutesPerWeek = weeklyMinutes(shape) * shape.split.lesson;
  if (lessonMinutesPerWeek <= 0) return Number.POSITIVE_INFINITY;
  return (LESSON_SPINE_HOURS * 60) / lessonMinutesPerWeek;
}

/** Study minutes the shape assigns to each bucket on a study-day. */
export function dailyAllocation(shape: StudyShape) {
  const total = shape.minutesPerDay;
  const review = Math.round(total * shape.split.review);
  const lesson = Math.round(total * shape.split.lesson);
  const output = Math.round(total * shape.split.output);
  // Input absorbs the rounding remainder so the buckets always sum to the day.
  const input = total - review - lesson - output;
  return { review, lesson, input, output };
}

/**
 * A block of a day. `break` blocks are inserted mechanically and are not study.
 */
export interface DayBlock {
  id: string;
  kind: "review" | "lesson" | "input" | "output" | "break";
  title: string;
  minutes: number;
  reason: string;
  href: string | null;
}

export interface ShapedDay {
  shapeId: ShapeId;
  blocks: DayBlock[];
  studyMinutes: number;
  /** Study plus breaks: the real length of the day. */
  elapsedMinutes: number;
  /** Said plainly when the shape is not realistic for most people. */
  caution: string | null;
}

export interface ShapedDayInput {
  dueCount?: number;
  /** A lesson is available to study today. */
  hasLesson?: boolean;
  nextUnit?: { id: string; title: string } | null;
}

/** Longest single study stretch before a break is forced. */
const MAX_STRETCH = 55;
/** Shorter than this is a rounding artefact, not a task worth scheduling. */
const MIN_BLOCK = 5;
/**
 * Cap on new lesson time in a single day. Units in the spine target 10–25
 * minutes, and consuming several of them back to back does not work: the spine
 * runs out, and new material is the part of a day that saturates first. Anything
 * a heavy shape allocates beyond this becomes input, which is where the real
 * gain lives at volume.
 */
const MAX_LESSON_MINUTES = 30;
const BREAK_MINUTES = 10;
const REVIEW_SECONDS_PER_CARD = 11;

/** Split `total` into `parts` near-equal integers that sum exactly to `total`. */
function splitEvenly(total: number, parts: number): number[] {
  const base = Math.floor(total / parts);
  const remainder = total - base * parts;
  return Array.from({ length: parts }, (_, index) => base + (index < remainder ? 1 : 0));
}

const TITLES: Record<Exclude<DayBlock["kind"], "break">, string> = {
  review: "Review due cards",
  lesson: "New lesson",
  input: "Comprehensible input",
  output: "Speaking with feedback",
};

const REASONS: Record<Exclude<DayBlock["kind"], "break">, string> = {
  review:
    "Retrieval of what is due. The only part of the day where skipping loses ground you already paid for.",
  lesson:
    "New material from the spine, which is a small and finite thing — about 55 hours total across all nine bands.",
  input:
    "Listening and reading at 90–98% known words. This is where most of the real gain comes from once the lessons thin out.",
  output:
    "Speaking with correction. Production does not fix listening, so it is scheduled alongside input rather than instead of it.",
};

/**
 * Compose one day at a shape's volume.
 *
 * Long shapes are split into sittings, and any single study stretch longer than
 * `MAX_STRETCH` gets a break: massed practice at the same total minutes learns
 * less than the split version, so the scheduler refuses to build one giant
 * block even if the learner asks for it.
 */
export function composeShapedDay(shape: StudyShape, input: ShapedDayInput = {}): ShapedDay {
  const dueCount = Math.max(0, input.dueCount ?? 0);
  const allocation = dailyAllocation(shape);
  const hasLesson = input.hasLesson ?? true;

  // Review is sized by the real backlog, but never allowed to eat the day.
  const backlogMinutes = (dueCount * REVIEW_SECONDS_PER_CARD) / 60;
  const reviewMinutes = Math.max(
    0,
    Math.round(Math.min(backlogMinutes, shape.minutesPerDay * (shape.split.review + 0.1))),
  );

  // New material saturates. Cap it and hand the surplus to input, which is the
  // only part of a long day that scales.
  const lessonMinutes = hasLesson ? Math.min(allocation.lesson, MAX_LESSON_MINUTES) : 0;

  // Keep the day the size the learner asked for. Whatever review does not use is
  // handed to input, and any extra review needed comes out of input — otherwise
  // a light review day silently becomes a short day, and a heavy one overruns.
  const inputMinutes = Math.max(
    0,
    allocation.input +
      (hasLesson ? allocation.lesson - lessonMinutes : allocation.lesson) +
      allocation.review -
      reviewMinutes,
  );

  // Each sitting gets a proportional share of every bucket, so a long day is
  // four mixed sittings rather than "all review, then all input".
  const queued: Array<{ kind: Exclude<DayBlock["kind"], "break">; minutes: number }> = [];
  if (reviewMinutes > 0) queued.push({ kind: "review", minutes: reviewMinutes });
  if (lessonMinutes > 0) queued.push({ kind: "lesson", minutes: lessonMinutes });
  if (inputMinutes > 0) queued.push({ kind: "input", minutes: inputMinutes });
  if (allocation.output > 0) queued.push({ kind: "output", minutes: allocation.output });

  const sittingCount = Math.max(1, shape.sittings);
  const sittingBuckets: Array<Array<{ kind: Exclude<DayBlock["kind"], "break">; minutes: number }>> =
    Array.from({ length: sittingCount }, () => []);

  for (const entry of queued) {
    // A lesson is not divisible. Four sittings of "First words 1" is not a day;
    // it is the same day repeated. Reviews and input are interchangeable, so
    // they split; a lesson does not.
    if (entry.kind === "lesson") {
      sittingBuckets[0].push(entry);
      continue;
    }

    // Leave small buckets whole; splitting a four-minute bucket four ways just
    // produces four useless blocks.
    if (entry.minutes < MIN_BLOCK * sittingCount) {
      sittingBuckets[0].push(entry);
      continue;
    }
    const shares = splitEvenly(entry.minutes, sittingCount);
    shares.forEach((minutes, index) => {
      if (minutes > 0) sittingBuckets[index].push({ kind: entry.kind, minutes });
    });
  }

  // Coalesce adjacent same-kind entries inside a sitting. Splitting a bucket for
  // distribution is an implementation detail; the learner should not see two
  // consecutive "input" blocks because of it.
  for (const bucket of sittingBuckets) {
    const merged: typeof bucket = [];
    for (const entry of bucket) {
      const previous = merged[merged.length - 1];
      if (previous && previous.kind === entry.kind) previous.minutes += entry.minutes;
      else merged.push({ ...entry });
    }
    bucket.length = 0;
    bucket.push(...merged);
  }

  // Build the day sitting by sitting. One rule is enforced here and nowhere
  // else: no stretch of study exceeds MAX_STRETCH, and no block is shorter than
  // MIN_BLOCK (a three-minute block is a rounding artefact, not a task).
  const blocks: DayBlock[] = [];
  let studyMinutes = 0;
  let blockIndex = 0;
  let stretch = 0;

  const pushBreak = (minutes: number, reason: string) => {
    blockIndex += 1;
    blocks.push({
      id: `break-${blockIndex}`,
      kind: "break",
      title: "Break",
      minutes,
      reason,
      href: null,
    });
    stretch = 0;
  };

  sittingBuckets.forEach((bucket, sittingNumber) => {
    if (sittingNumber > 0 && shape.sittings > 1 && stretch > 0) {
      pushBreak(
        BREAK_MINUTES,
        "A real break between sittings, not a scroll. Split practice at the same total minutes is learned better than one long block.",
      );
    }

    for (const entry of bucket) {
      let remainingBlock = entry.minutes;
      // Choose the chunk size once, up front. Recomputing it as room runs out
      // re-splits the same minutes into ever-smaller blocks (19, then 10, 5, 4).
      const chunkSize = Math.min(
        MAX_STRETCH,
        Math.ceil(entry.minutes / Math.ceil(entry.minutes / MAX_STRETCH)),
      );

      // If the current stretch cannot hold a whole chunk, end it rather than
      // squeezing in a runt block.
      if (stretch > 0 && MAX_STRETCH - stretch < chunkSize) {
        pushBreak(
          Math.round(BREAK_MINUTES / 2),
          "Attention does not survive a stretch longer than this.",
        );
      }

      while (remainingBlock > 0) {
        const piece = Math.min(remainingBlock, chunkSize);
        blockIndex += 1;
        blocks.push({
          id: `${entry.kind}-${blockIndex}`,
          kind: entry.kind,
          title:
            entry.kind === "lesson" && input.nextUnit
              ? input.nextUnit.title
              : TITLES[entry.kind],
          minutes: piece,
          reason:
            entry.kind === "review"
              ? dueCount > 0
                ? `You have ${dueCount} cards due. This clears about ${Math.floor((piece * 60) / REVIEW_SECONDS_PER_CARD)} of them.`
                : REASONS.review
              : REASONS[entry.kind],
          href: hrefFor(entry.kind, input.nextUnit),
        });
        studyMinutes += piece;
        stretch += piece;
        remainingBlock -= piece;

        if (remainingBlock > 0) {
          pushBreak(
            Math.round(BREAK_MINUTES / 2),
            "Attention does not survive a stretch longer than this.",
          );
        }
      }
    }
  });

  const elapsedMinutes = blocks.reduce((sum, block) => sum + block.minutes, 0);

  return {
    shapeId: shape.id,
    blocks,
    studyMinutes,
    elapsedMinutes,
    caution:
      shape.id === "sabbatical"
        ? "Eight hours is a full-time commitment and the least forgiving shape to start with. If you have not done two hours a day for a month, start with Intensive."
        : shape.id === "intensive"
          ? "Unsustainable for years. Treat it as a defined stretch, not a lifestyle."
          : null,
  };
}

function hrefFor(
  kind: Exclude<DayBlock["kind"], "break">,
  nextUnit: { id: string } | null | undefined,
): string | null {
  switch (kind) {
    case "review":
      return "/review";
    case "lesson":
      return nextUnit ? `/hsk/unit/${nextUnit.id}` : "/hsk";
    case "input":
      return "/immerse";
    case "output":
      return "/tutors";
  }
}
