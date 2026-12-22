/**
 * Watching instead of asking.
 *
 * The runner could only know a stage was finished if the learner pressed
 * "Done", which means the plan's evidence was a promise rather than a record.
 * Meanwhile every stage that matters already writes its own proof:
 *
 *   review   — FSRS cards store `lastReview`
 *   lesson   — the unit id lands in `dao.units.v1`, and its time in `dao.units-at.v1`
 *   drill    — `dao.practice.v1` gets one row per answered item
 *   tutor    — a spoken line is a `speaking` row in the practice log
 *
 * So the honest rule is: a stage is done when *its own* evidence appeared after
 * the stage became current. No timestamps are invented and nothing is inferred
 * from a page view — opening `/review` and leaving does not clear a review
 * block, because no card was graded.
 *
 * The lesson window is the one that used to be missing, and it cost a whole
 * day: a unit finished last week satisfied today's lesson the instant the
 * session loaded. The unit's completion time is recorded next to the set (see
 * `unit-clock.ts`), so the lesson now has the same `since` rule as the rest.
 * A unit completed by an older browser, whose time was never written, is read
 * as *not* done-in-this-window: the learner can mark it, but the runner will
 * not claim work it cannot see.
 *
 * Immersion is the exception, and it says so: there is no local record of
 * watching something, so the learner still marks that one themselves.
 */

import { readPracticeLog, type PracticeAttempt } from "@/lib/drills/local-log";
import { readCompletedUnits } from "@/lib/hsk/local-progress";
import { readLocalReviewCards } from "@/lib/review/local";
import type { SessionStage } from "@/lib/session/model";
import { readUnitCompletionTimes } from "@/lib/session/unit-clock";
import { readWritingProgress } from "@/lib/writing/curriculum";

/** A drill needs this many answered items before it counts as done. */
export const MIN_DRILL_ATTEMPTS = 3;
/** A tutor block needs two graded responses, not one lucky one. */
export const MIN_TUTOR_ATTEMPTS = 2;

export interface Inference {
  /** True when evidence arrived after the stage became current. */
  done: boolean;
  /** What was found, phrased for the learner. Null when nothing is being watched. */
  why: string | null;
  /** False for stages that cannot be observed, so the UI does not claim to watch. */
  observable: boolean;
}

function storageOf(explicit?: Storage): Storage | null {
  if (explicit) return explicit;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Tutor attempts, read defensively: they live in another module's key. */
function readTutorAttempts(storage?: Storage): number[] {
  const store = storageOf(storage);
  if (!store) return [];
  try {
    const raw = store.getItem("dao:tutor-attempts:v1");
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((entry) => (entry && typeof entry === "object" ? (entry as { at?: unknown }).at : null))
      .filter((at): at is number => typeof at === "number" && Number.isFinite(at));
  } catch {
    return [];
  }
}

function unitIdOf(href: string): string | null {
  const match = /^\/hsk\/unit\/([A-Za-z0-9-]+)$/.exec(href);
  return match ? match[1] : null;
}

/** Which practice kinds count for this stage. */
function practiceKinds(stage: SessionStage): PracticeAttempt["kind"][] {
  if (stage.href.startsWith("/drills/tone")) return ["tone"];
  if (stage.href.startsWith("/drills/grammar")) return ["grammar"];
  if (stage.href.startsWith("/drills/listening")) return ["listening"];
  // The scene can point at any drill; accept any drill evidence.
  if (stage.href.startsWith("/drills")) return ["tone", "grammar", "listening"];
  return [];
}

export interface InferOptions {
  /** When the stage became current. */
  since: Date;
  now?: Date;
  storage?: Storage;
}

/**
 * Has this stage produced its own evidence since it became current?
 *
 * The window is deliberately `since` rather than "today": a session is the unit
 * of work, and a review finished before pressing Start belongs to whatever the
 * learner was doing then, not to this session.
 */
export function inferStage(stage: SessionStage, options: InferOptions): Inference {
  const since = options.since.getTime();
  const now = (options.now ?? new Date()).getTime();
  if (!Number.isFinite(since) || now <= since) return { done: false, why: null, observable: true };

  const storage = options.storage;

  if (stage.kind === "review" || stage.href === "/review") {
    const cards = readLocalReviewCards(storage);
    const graded = cards.filter((card) => {
      const at = card.card.lastReview?.getTime();
      return typeof at === "number" && at > since;
    });
    if (graded.length === 0) {
      return { done: false, why: null, observable: true };
    }
    return {
      done: true,
      why: `${graded.length} card${graded.length === 1 ? "" : "s"} graded in review.`,
      observable: true,
    };
  }

  if (stage.kind === "lesson") {
    const unitId = unitIdOf(stage.href);
    if (!unitId) return { done: false, why: null, observable: false };
    const completed = readCompletedUnits(storage);
    if (!completed.includes(unitId)) return { done: false, why: null, observable: true };

    // Same window as review and drill: the unit has to have been finished
    // after this stage became current. A completion with no recorded time
    // (written before this browser kept times) cannot be placed in the
    // window, so it does not count; "Mark done" is still one tap away.
    const at = readUnitCompletionTimes(storage).get(unitId);
    if (at === undefined || at <= since) {
      return { done: false, why: null, observable: true };
    }
    return { done: true, why: "This unit was finished during this session.", observable: true };
  }

  // The handwriting canvas keeps its own store (`dao.writing.v1`), one record
  // per character with the last attempt's clock. A stage pointing at /write is
  // done when enough characters were attempted after it became current — the
  // same evidence rule as a drill, read from the store that actually holds it.
  if (stage.href.startsWith("/write")) {
    const writing = Object.values(readWritingProgress(storage)).filter(
      (record) => record.attempts > 0 && record.lastAt > since,
    );
    if (writing.length < MIN_DRILL_ATTEMPTS) return { done: false, why: null, observable: true };
    return {
      done: true,
      why: `${writing.length} characters attempted on the handwriting canvas.`,
      observable: true,
    };
  }

  const kinds = practiceKinds(stage);
  if (kinds.length > 0) {
    const attempts = readPracticeLog(storage).filter((entry) => {
      const at = Date.parse(entry.at);
      return Number.isFinite(at) && at > since && kinds.includes(entry.kind);
    });
    if (attempts.length < MIN_DRILL_ATTEMPTS) {
      return { done: false, why: null, observable: true };
    }
    const correct = attempts.filter((entry) => entry.correct).length;
    return {
      done: true,
      why: `${attempts.length} ${attempts.length === 1 ? "question" : "questions"} answered, ${correct} correct.`,
      observable: true,
    };
  }

  if (stage.kind === "tutor") {
    // The daily speaking stage opens `/speaking`, whose loop records one row
    // per first-attempt exchange in the practice log. That is the only path
    // that also moves `speaking.survival`, so it is the one worth watching.
    if (stage.href.startsWith("/speaking")) {
      const spoken = readPracticeLog(storage).filter((entry) => {
        const at = Date.parse(entry.at);
        return entry.kind === "speaking" && Number.isFinite(at) && at > since;
      });
      if (spoken.length < MIN_TUTOR_ATTEMPTS) return { done: false, why: null, observable: true };
      return {
        done: true,
        why: `${spoken.length} spoken lines recorded.`,
        observable: true,
      };
    }

    // Older stages (and the atlas's speaking scene) still point at the tutor
    // roster, whose own record is `dao:tutor-attempts:v1`.
    const attempts = readTutorAttempts(storage).filter((at) => at > since);
    if (attempts.length < MIN_TUTOR_ATTEMPTS) return { done: false, why: null, observable: true };
    return {
      done: true,
      why: `${attempts.length} responses graded by a tutor.`,
      observable: true,
    };
  }

  // Immersion, breaks, and anything without a signal. Saying "observable: false"
  // is the point: the runner must not imply it is watching when it is not.
  return { done: false, why: null, observable: false };
}

/** One line the runner can show under the stage, so the rule is not a mystery. */
export function watchRule(stage: SessionStage): string {
  switch (stage.kind) {
    case "review":
      return "Completes itself when you grade cards in review.";
    case "lesson":
      return "Completes itself when this unit is finished during this session.";
    case "drill":
      return stage.href.startsWith("/write")
        ? `Completes itself after ${MIN_DRILL_ATTEMPTS} characters written.`
        : `Completes itself after ${MIN_DRILL_ATTEMPTS} answered questions.`;
    case "tutor":
      return stage.href.startsWith("/speaking")
        ? `Completes itself after ${MIN_TUTOR_ATTEMPTS} spoken lines.`
        : `Completes itself after ${MIN_TUTOR_ATTEMPTS} graded responses.`;
    case "immersion":
      return "Nothing records this locally, so mark it yourself when you are done.";
    default:
      return "Mark this one yourself.";
  }
}
