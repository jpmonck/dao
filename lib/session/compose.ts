/**
 * Turning a plan into a session.
 *
 * `composePlan` and `composeAtlasPlan` answer "what should I do today"; this
 * module answers "in what order, and what happens when I tap Start". The
 * ordering is the pedagogy: retrieval first (the only work that is actually
 * lost if skipped), then new input, then the day's scene, then immersion.
 *
 * The allocator is deliberately greedy and boring. Each stage asks for minutes;
 * it gets them in priority order while the budget lasts. If a stage cannot be
 * afforded it is dropped rather than shrunk below usefulness, because a
 * two-minute lesson is not a lesson — it is a reminder that today did not fit,
 * which is what the end card is for.
 */

import type { HskBand } from "@/content/schema";
import type { AtlasPlan } from "@/lib/planner/atlas-plan";
import type { SessionPlan } from "@/lib/planner/compose";
import type { SessionStage, StageKind } from "@/lib/session/model";

/** Below this a stage is not worth opening, so it is dropped instead. */
const MIN_STAGE_MINUTES = 3;
/** A single stage should not swallow the day. */
const LESSON_CAP_RATIO = 0.45;
const SCENE_MINUTES = 8;
const IMMERSION_MINUTES = 5;

export interface ComposeSessionInput {
  /** The spine plan: review, lesson, tone repair, tutor. */
  spine: SessionPlan;
  /** The atlas plan. Its primary block becomes today's scene. */
  atlas?: AtlasPlan | null;
  minutesAvailable: number;
  /** Include the immersion stage. Off for very short sessions. */
  includeImmersion?: boolean;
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
 * Compose today's session from both planners.
 *
 * Priority is the order a learner can defend: clear what is due, learn
 * something new, practise the day's scene, then get input. Tone repair slots
 * between the scene and immersion because it is optional in a way the others
 * are not — it repeats a weakness rather than introducing anything.
 */
export function composeSession(input: ComposeSessionInput): ComposedSession {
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
  const review = input.spine.blocks.find((block) => block.kind === "review");
  if (review?.href) {
    const minutes = Math.min(review.minutes, remaining);
    if (minutes >= MIN_STAGE_MINUTES) {
      stages.push({
        ...stage("review", "review", review.title, review.reason, minutes, review.href, true),
      });
      remaining -= minutes;
    }
  }

  // 2. New input, capped so the rest of the day survives.
  const lesson = input.spine.blocks.find((block) => block.kind === "lesson");
  if (lesson?.href) {
    const wanted = Math.min(lesson.minutes, Math.max(MIN_STAGE_MINUTES, Math.floor(budget * LESSON_CAP_RATIO)));
    take(stage("lesson", "lesson", lesson.title, lesson.reason, wanted, lesson.href), { minutes: wanted });
  }

  // 3. Today's scene, from the atlas.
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

  // 4. Tone repair, if the spine plan asked for one.
  const drill = input.spine.blocks.find(
    (block) => block.kind === "drill" && block.id !== "first-sounds",
  );
  if (drill?.href) {
    take(stage("drill", "drill", drill.title, drill.reason, Math.min(6, drill.minutes), drill.href));
  }

  // 5. Immersion. Last because it is the easiest to do elsewhere and the
  //    easiest to fake; it should not displace retrieval or a lesson.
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

  // 6. Speaking, with whatever is left. First to go, by design.
  const tutor = input.spine.blocks.find((block) => block.kind === "tutor");
  if (tutor?.href && remaining >= 8) {
    take(stage("tutor", "tutor", tutor.title, tutor.reason, Math.min(8, tutor.minutes), tutor.href));
  }

  if (stages.length === 0) {
    // Never hand back an empty day: an empty session is a dead end, and a dead
    // end is exactly what this ship exists to remove.
    const fallback = composeFallback({ band: 1, dueCount: 0, minutesAvailable: budget });
    return { ...fallback, dropped };
  }

  return { stages, budgetMinutes: budget, fallback: false, dropped };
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
