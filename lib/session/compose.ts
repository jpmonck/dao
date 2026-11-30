/**
 * Turning a plan into a session.
 *
 * `composePlan` and `composeAtlasPlan` answer "what should I do today"; this
 * module answers "in what order, and what happens when I tap Start". The
 * ordering is the pedagogy: retrieval first (the only work that is actually
 * lost if skipped), then new input, then production, then the day's scene and
 * immersion.
 *
 * Speaking sits third, before the scene and immersion, because it was last and
 * required eight spare minutes: the default twenty-five-minute day had no
 * speaking in it at any band. Production is the product's north star, so it is
 * scheduled from what remains (three minutes at the floor) rather than dropped
 * when the day is tight.
 *
 * The allocator is deliberately greedy and boring. Each stage asks for minutes;
 * it gets them in priority order while the budget lasts. If a stage cannot be
 * afforded it is dropped rather than shrunk below usefulness, because a
 * two-minute lesson is not a lesson — it is a reminder that today did not fit,
 * which is what the end card is for.
 */

import type { HskBand } from "@/content/schema";
import type { AtlasPlan } from "@/lib/planner/atlas-plan";
import type { PlanLesson, SessionPlan } from "@/lib/planner/compose";
import { readSpeakingRepairWarmup, type SpeakingRepairWarmup } from "@/lib/speaking/repair-store";
import type { SessionStage, StageKind } from "@/lib/session/model";

/** Below this a stage is not worth opening, so it is dropped instead. */
const MIN_STAGE_MINUTES = 3;
/** A single stage should not swallow the day. */
const LESSON_CAP_RATIO = 0.45;
const SCENE_MINUTES = 8;
const IMMERSION_MINUTES = 5;
/** A session teaches at most this many units; four is already a long day. */
const MAX_SESSION_LESSONS = 4;

/**
 * The speaking repair is one line: hear it, say it, try it once more. Three
 * minutes is the smallest honest block; a single minute would be a reminder
 * rather than a warm-up.
 */
export const SPEAKING_WARMUP_MINUTES = 3;

export interface ComposeSessionInput {
  /** The spine plan: review, lesson, tone repair, tutor. */
  spine: SessionPlan;
  /** The atlas plan. Its primary block becomes today's scene. */
  atlas?: AtlasPlan | null;
  minutesAvailable: number;
  /** Include the immersion stage. Off for very short sessions. */
  includeImmersion?: boolean;
  /**
   * The speaking line to open with, if any.
   *
   * Omitted (`undefined`) reads this browser's saved repair, which is how
   * `/today` gets it without passing anything. `null` forces a plan with no
   * warm-up and is the pure/test path: no storage is touched.
   */
  repair?: SpeakingRepairWarmup | null;
}

export interface ComposedSession {
  stages: SessionStage[];
  budgetMinutes: number;
  /** True when the composer had to build the fallback instead of a full day. */
  fallback: boolean;
  /** Seconds-level honesty: what could not fit. */
  dropped: Array<{ kind: StageKind; title: string; reason: string }>;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function stage(
  id: string,
  kind: StageKind,
  title: string,
  reason: string,
  minutes: number,
  href: string,
  required = false,
): SessionStage {
  return { id, kind, title, reason, minutes: Math.max(1, Math.round(minutes)), href, required };
}

/** The day's scene: the milestone the atlas says carries today. */
function sceneFrom(atlas: AtlasPlan | null | undefined): SessionStage | null {
  if (!atlas) return null;
  const primary =
    atlas.blocks.find((block) => block.slot === "primary" && block.href) ??
    atlas.blocks.find((block) => block.milestoneId && block.href);
  if (!primary?.href) return null;

  return stage(
    `scene:${primary.milestoneId ?? primary.id}`,
    "drill",
    primary.title,
    primary.approximate
      ? `${primary.reason} Closest available screen; the purpose-built one is not built yet.`
      : primary.reason,
    Math.min(SCENE_MINUTES, primary.minutes),
    primary.href,
  );
}

/**
 * Compose today's session from both planners, opening with a recent speaking
 * repair when one fits.
 *
 * Priority is the order a learner can defend: clear what is due, learn
 * something new, say it aloud, practise the day's scene, then get input. Tone
 * repair slots between the scene and immersion because it is optional in a way
 * the others are not — it repeats a weakness rather than introducing anything.
 *
 * The composition is a pure function of its input except for one browser-only
 * default: when `repair` is omitted, the saved speaking repair is read from
 * local storage (null on the server). Pass `repair: null` to compose without
 * touching storage, which is what tests should do.
 */
export function composeSession(input: ComposeSessionInput): ComposedSession {
  const base = composeCore(input);
  const repair = input.repair === undefined ? readSpeakingRepairWarmup() : input.repair;
  // The warm-up is a measured repair, so it has first claim on slack. A second
  // unit is new material and gets what is left, never a minute that another
  // stage had.
  return withExtraLessons(withSpeakingWarmup(base, repair), input.spine.extraLessons);
}

function composeCore(input: ComposeSessionInput): ComposedSession {
  const budget = clamp(Math.round(input.minutesAvailable), 2, 240);
  const stages: SessionStage[] = [];
  const dropped: ComposedSession["dropped"] = [];
  let remaining = budget;

  const take = (candidate: SessionStage | null, request: Partial<Pick<SessionStage, "minutes">> = {}) => {
    if (!candidate) return;
    const wanted = request.minutes ?? candidate.minutes;
    if (wanted > remaining) {
      dropped.push({
        kind: candidate.kind,
        title: candidate.title,
        reason: `${wanted} minutes wanted, ${remaining} left. Dropped rather than shrunk to something useless.`,
      });
      return;
    }
    const minutes = Math.max(MIN_STAGE_MINUTES, wanted);
    if (minutes > remaining) {
      dropped.push({
        kind: candidate.kind,
        title: candidate.title,
        reason: `Only ${remaining} minutes left.`,
      });
      return;
    }
    stages.push({ ...candidate, minutes: Math.round(minutes) });
    remaining -= minutes;
  };

  // 0. First sounds. On a first day there is nothing due and nothing to repair;
  //    the tone drill is the one stage that must come before new words, because
  //    a tone learned wrong is paid for again on every word after it.
  const firstSounds = input.spine.blocks.find((block) => block.id === "first-sounds");
  if (firstSounds?.href) {
    take(
      stage("first-sounds", "drill", firstSounds.title, firstSounds.reason, firstSounds.minutes, firstSounds.href, true),
    );
  }

  // 1. Retrieval. Required when it exists: this is the only work that is
  //    actually lost by skipping.
  //
  // The spine sizes the block from the real backlog (11 seconds a card), so a
  // single unit's worth of newly seeded cards can round to one or two minutes.
  // Dropping retrieval because the backlog is small would recreate the exact
  // defect this session exists to fix, so the stage gets the smallest honest
  // block instead: three minutes, never more than what is left.
  const review = input.spine.blocks.find((block) => block.kind === "review");
  if (review?.href && remaining >= MIN_STAGE_MINUTES) {
    const minutes = Math.min(remaining, Math.max(MIN_STAGE_MINUTES, review.minutes));
    stages.push({
      ...stage("review", "review", review.title, review.reason, minutes, review.href, true),
    });
    remaining -= minutes;
  }

  // 2. New input, capped so the rest of the day survives.
  const lesson = input.spine.blocks.find((block) => block.kind === "lesson");
  if (lesson?.href) {
    const wanted = Math.min(lesson.minutes, Math.max(MIN_STAGE_MINUTES, Math.floor(budget * LESSON_CAP_RATIO)));
    take(stage("lesson", "lesson", lesson.title, lesson.reason, wanted, lesson.href), { minutes: wanted });
  }

  // 3. Speaking. Third, not last: production is the point of the product, and
  //    when it was scheduled last it never happened on a default day. It takes
  //    at most eight minutes and never less than the stage floor, and it is
  //    placed before the scene and immersion so those cannot consume its room.
  const tutor = input.spine.blocks.find((block) => block.kind === "tutor");
  if (tutor?.href && remaining >= MIN_STAGE_MINUTES) {
    const minutes = Math.min(8, tutor.minutes, remaining);
    take(stage("tutor", "tutor", tutor.title, tutor.reason, minutes, tutor.href));
  }

  // 4. Today's scene, from the atlas.
  //
  // Unless the day is already standing on that screen. On the first day the
  // atlas's scene is the tone drill, and "first sounds" is the tone lesson: one
  // is a test of the other, and shipping both is a copy of the day rather than
  // a second stage.
  const scene = sceneFrom(input.atlas);
  const screen = (href: string) => href.split("?")[0];
  const toneScreen = (href: string) => /^\/drills\/tones?(\/|$)/.test(href);
  const alreadyOpen = scene
    ? stages.some(
        (entry) =>
          screen(entry.href) === screen(scene.href) ||
          (toneScreen(entry.href) && toneScreen(scene.href)),
      )
    : false;
  if (!alreadyOpen) take(scene);

  // 5. Tone repair, if the spine plan asked for one.
  const drill = input.spine.blocks.find(
    (block) => block.kind === "drill" && block.id !== "first-sounds",
  );
  if (drill?.href) {
    take(stage("drill", "drill", drill.title, drill.reason, Math.min(6, drill.minutes), drill.href));
  }

  // 6. Immersion. Last because it is the easiest to do elsewhere and the
  //    easiest to fake; it should not displace retrieval, a lesson or speaking.
  // A short day should deepen the lesson rather than tour; immersion starts
  // earning its place at twenty minutes.
  // Not on the first day: five minutes of native material a beginner understands
  // none of is not input, it is wallpaper. The first day's extra minutes belong
  // to production instead.
  if (
    input.includeImmersion !== false &&
    budget >= 20 &&
    remaining >= IMMERSION_MINUTES &&
    !firstSounds?.href
  ) {
    take(
      stage(
        "immersion",
        "immersion",
        "Five minutes of native input",
        "Real material you did not choose for difficulty. Comprehension at 70–80% is the target: harder than the lesson, not harder than you.",
        IMMERSION_MINUTES,
        "/immerse",
      ),
    );
  }

  if (stages.length === 0) {
    // Never hand back an empty day: an empty session is a dead end, and a dead
    // end is exactly what this ship exists to remove.
    const fallback = composeFallback({ band: 1, dueCount: 0, minutesAvailable: budget });
    return { ...fallback, dropped };
  }

  return { stages, budgetMinutes: budget, fallback: false, dropped };
}

/**
 * The one line that opens the day.
 *
 * `origin` is doing honesty work here. A spoken repair is a measured failure and
 * the copy may name what the recogniser heard. A typed rehearsal is not
 * measured at all, so the row says practice and deliberately does not repeat
 * the repair's `why`, which is written in recogniser language. When the origin
 * is unrecorded — the usual case today — it says practice without asserting
 * either that the learner typed it or that they failed it aloud.
 */
function speakingWarmupStage(warmup: SpeakingRepairWarmup): SessionStage {
  const { repair, origin, band } = warmup;
  const href = band ? `/speaking?band=${band}` : "/speaking";
  const line = `「${repair.hanzi}」`;

  if (origin === "typed") {
    return stage(
      "speaking-repair",
      "drill",
      `Say aloud a line you only typed: ${line}`,
      `You typed ${line} (${repair.pinyin}) in a rehearsal, so no speaking result was measured. Saying it aloud once is practice, not a correction.`,
      SPEAKING_WARMUP_MINUTES,
      href,
    );
  }

  if (origin === "unrecorded") {
    return stage(
      "speaking-repair",
      "drill",
      `Practise a line with no spoken result: ${line}`,
      `No spoken result is recorded for ${line} (${repair.pinyin}), so this is practice, not a correction. Saying it aloud once is the repair.`,
      SPEAKING_WARMUP_MINUTES,
      href,
    );
  }

  return stage(
    "speaking-repair",
    "drill",
    `Speak one line the last loop missed: ${line}`,
    `Your last spoken loop did not resolve ${line} (${repair.pinyin}). ${repair.why} It opens the session because a line that failed once is the cheapest thing to fix today.`,
    SPEAKING_WARMUP_MINUTES,
    href,
  );
}

/**
 * Put the warm-up in front only when the composed day can afford it.
 *
 * The rule is deliberately conservative: the normal plan is composed first and
 * the warm-up is added only out of slack. It never takes minutes from a stage,
 * so a learner with no speaking history sees exactly the plan they saw before,
 * and a learner with a repair never loses the lesson or the review because of
 * it. When there is no slack the stage is skipped and said so in `dropped`.
 */
function withSpeakingWarmup(
  base: ComposedSession,
  repair: SpeakingRepairWarmup | null | undefined,
): ComposedSession {
  if (!repair || base.fallback) return base;

  const warmup = speakingWarmupStage(repair);
  const used = base.stages.reduce((sum, entry) => sum + entry.minutes, 0);

  if (used + warmup.minutes > base.budgetMinutes) {
    return {
      ...base,
      dropped: [
        {
          kind: warmup.kind,
          title: warmup.title,
          reason: `A ${warmup.minutes}-minute warm-up needs room the day does not have: ${used} of ${base.budgetMinutes} minutes are already planned. Skipped rather than pushing a stage out.`,
        },
        ...base.dropped,
      ],
    };
  }

  return { ...base, stages: [warmup, ...base.stages] };
}

const BAND_LABEL = (band: HskBand) => (band === 7 ? "7-9" : String(band));

/**
 * Add later units, but only out of slack.
 *
 * The plan is composed first and this function can only append. It measures the
 * minutes the day actually has left after the warm-up, retrieval, the first
 * lesson, the scene, immersion and speaking, and adds a lesson only when that
 * remainder can hold one. Nothing is re-sized or removed to make room; when
 * there is not enough time the unit is reported in `dropped` with its arithmetic
 * instead of quietly pushing a stage out. This is the same discipline
 * `withSpeakingWarmup` uses, applied after it so a measured repair keeps first
 * claim on the slack.
 */
function withExtraLessons(
  base: ComposedSession,
  extra: ReadonlyArray<PlanLesson> | undefined,
): ComposedSession {
  const candidates = (extra ?? []).slice(0, MAX_SESSION_LESSONS - 1);
  if (candidates.length === 0 || base.fallback) return base;

  // Without a first lesson there is no day to extend: a second unit must not
  // appear when the first one did not fit.
  const coreIndex = base.stages.findIndex((entry) => entry.kind === "lesson");
  if (coreIndex === -1) return base;

  const stages = base.stages.slice();
  const dropped = [...base.dropped];
  let insertAt = coreIndex + 1;
  let used = stages.reduce((sum, entry) => sum + entry.minutes, 0);

  for (const lesson of candidates) {
    const available = Math.max(0, base.budgetMinutes - used);
    const wanted = Math.max(MIN_STAGE_MINUTES, Math.round(lesson.targetMinutes));
    // A second unit must fit whole. A six-minute slice of a ten-minute lesson
    // is not a second lesson; it is the first one shortened by the back door.
    if (available < wanted) {
      dropped.push({
        kind: "lesson",
        title: lesson.title,
        reason: `Another unit needs ${wanted} minutes, and ${used} of ${base.budgetMinutes} are already scheduled. Added only out of real slack, never by shortening review, the first lesson, practice or speaking.`,
      });
      break;
    }

    stages.splice(
      insertAt,
      0,
      stage(
        `lesson:${lesson.id}`,
        "lesson",
        lesson.title,
        `Another unit in HSK ${BAND_LABEL(lesson.band)}. It fits in the ${wanted} minutes this session had left after every other stage, so it adds new material without shortening one.`,
        wanted,
        `/hsk/unit/${lesson.id}`,
      ),
    );
    insertAt += 1;
    used += wanted;
  }

  return { ...base, stages, dropped };
}

export interface FallbackInput {
  band: HskBand;
  dueCount: number;
  minutesAvailable: number;
  /**
   * Units finished, so a brand-new learner gets the tone lesson rather than the
   * tone test. Defaults to none: a fallback with no history is day one.
   */
  completedUnitCount?: number;
}

/**
 * The two-minute session.
 *
 * The purpose is narrow: a day is about to be missed, and the difference
 * between a two-minute session and none is the streak and the habit. It has to
 * be genuinely doable standing up, so it is one thing, not a short version of
 * everything.
 */
export function composeFallback(input: FallbackInput): ComposedSession {
  const budget = clamp(Math.round(input.minutesAvailable), 2, 10);
  const band = input.band === 7 ? "7-9" : String(input.band);

  const stages: SessionStage[] = [];
  if (input.dueCount > 0) {
    stages.push(
      stage(
        "review",
        "review",
        `Clear ${Math.min(input.dueCount, 6)} due card${input.dueCount === 1 ? "" : "s"}`,
        "Two minutes of retrieval is enough to keep the schedule honest. Nothing new today.",
        Math.min(budget, 3),
        "/review",
        true,
      ),
    );
  } else {
    const firstLesson = (input.completedUnitCount ?? 0) === 0;
    stages.push(
      stage(
        "tone",
        "drill",
        firstLesson
          ? "Hear the four tones once"
          : `Two minutes of tone pairs, HSK ${band}`,
        firstLesson
          ? "No cards are due and nothing has been learned yet, so the smallest useful thing is the sound system itself: one syllable, four pitches, four meanings."
          : "No cards are due, so this is the smallest thing that still counts: hear a syllable, pick the tone.",
        Math.min(budget, 3),
        firstLesson ? `/drills/tone/first?band=${input.band}` : `/drills/tone?band=${input.band}`,
        true,
      ),
    );
  }

  return { stages, budgetMinutes: budget, fallback: true, dropped: [] };
}

// ---------------------------------------------------------------------------
// End card
// ---------------------------------------------------------------------------

export interface EndCardInput {
  done: number;
  total: number;
  minutes: number;
  /** A stage title that was completed, used as the win when nothing else is known. */
  firstWinTitle: string | null;
  /** The evidence that regressed, if any. */
  failed: string | null;
  /** The weakest tone, if the drills know one. */
  weakTone: string | null;
  /** What tomorrow starts with. Null when the plan could not be composed. */
  tomorrowTitle: string | null;
  streakDays: number;
  repaired: number;
}

export interface EndCard {
  headline: string;
  win: string;
  fix: string | null;
  tomorrow: string;
}

const TONE_NAME: Record<number, string> = {
  1: "first tone",
  2: "second tone",
  3: "third tone",
  4: "fourth tone",
};

/**
 * The three sentences that turn a completed session into a next session.
 *
 * One win, one fix, tomorrow's first move. The fix is drawn from evidence
 * rather than encouragement — a card that says "great job" and nothing else is
 * a slot machine, and this is supposed to be a coach.
 */
export function endCardOf(input: EndCardInput): EndCard {
  const allDone = input.total > 0 && input.done === input.total;

  const stageWord = input.total === 1 ? "stage" : "stages";
  const headline = allDone
    ? `Session complete — ${input.done} of ${input.total} ${stageWord}, ${input.minutes} minutes.`
    : `You stopped after ${input.done} of ${input.total} ${stageWord} (${input.minutes} minutes).`;

  const win = allDone
    ? `You did the whole thing${input.minutes > 0 ? ` in ${input.minutes} minutes` : ""}.`
    : input.firstWinTitle
      ? `You still finished: ${input.firstWinTitle}.`
      : "You showed up, which is the part most days are missing.";

  const fix = input.failed
    ? `${input.failed} regressed. Tomorrow starts there rather than moving on.`
    : input.weakTone && TONE_NAME[Number(input.weakTone)]
      ? `${TONE_NAME[Number(input.weakTone)]} is still your weakest contrast. It goes first tomorrow.`
      : null;

  const streak =
    input.streakDays > 1
      ? `Streak: ${input.streakDays} days${input.repaired > 0 ? `, ${input.repaired} of them bridged by a short day` : ""}. `
      : "";

  const tomorrow = input.tomorrowTitle
    ? `${streak}Tomorrow opens with ${input.tomorrowTitle}.`
    : `${streak}Tomorrow's plan is not ready yet — take the placement ladder or start a unit.`;

  return { headline, win, fix, tomorrow };
}
