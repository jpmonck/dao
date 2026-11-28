/**
 * Watching instead of asking.
 *
 * The runner could only know a stage was finished if the learner pressed
 * "Done", which means the plan's evidence was a promise rather than a record.
 * Meanwhile every stage that matters already writes its own proof:
 *
 *   review   — FSRS cards store `lastReview`
 *   lesson   — the unit id lands in `dao.units.v1`
 *   drill    — `dao.practice.v1` gets one row per answered item
 *   tutor    — `dao:tutor-attempts:v1` gets one row per response
 *
 * So the honest rule is: a stage is done when *its own* evidence appeared after
 * the stage became current. No timestamps are invented and nothing is inferred
 * from a page view — opening `/review` and leaving does not clear a review
 * block, because no card was graded.
 *
 * Immersion is the exception, and it says so: there is no local record of
 * watching something, so the learner still marks that one themselves.
 */

import { readPracticeLog, type PracticeAttempt } from "@/lib/drills/local-log";
import { readCompletedUnits } from "@/lib/hsk/local-progress";
import { readLocalReviewCards } from "@/lib/review/local";
import type { SessionStage } from "@/lib/session/model";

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
    return { done: true, why: `${unitId} is marked complete.`, observable: true };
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
      why: `${attempts.length} drill items answered, ${correct} correct.`,
      observable: true,
    };
  }

  if (stage.kind === "tutor") {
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
      return "Completes itself when the lesson marks the unit done.";
    case "drill":
      return `Completes itself after ${MIN_DRILL_ATTEMPTS} answered items.`;
    case "tutor":
      return `Completes itself after ${MIN_TUTOR_ATTEMPTS} graded responses.`;
    case "immersion":
      return "Nothing records this locally, so mark it yourself when you are done.";
    default:
      return "Mark this one yourself.";
  }
}
