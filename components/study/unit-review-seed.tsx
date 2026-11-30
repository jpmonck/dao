"use client";

import { useEffect } from "react";

import { isUnitComplete, onUnitCompleted } from "@/lib/hsk/local-progress";
import { seedUnitIntoReview, type ReviewWordSeed } from "@/lib/review/local";

/**
 * The one handoff from lesson completion to spaced review.
 *
 * Both ways a unit is completed — the audio lesson finishing and the explicit
 * "Mark unit complete" button — call `markUnitComplete`, which announces the
 * completion. This component is the only listener: it holds the unit's words
 * from the server render and turns the completion into FSRS cards. Nothing is
 * rendered; it exists so the review module, not each completion UI, owns the
 * card shape.
 *
 * It also runs once on mount, which covers a unit completed before this handoff
 * existed (or one whose cards were deleted): reopening the unit restores the
 * cards without duplicating the ones already there.
 */
export function UnitReviewSeed({
  unitId,
  words,
}: {
  unitId: string;
  words: ReviewWordSeed[];
}) {
  useEffect(() => {
    const seed = () => {
      if (!isUnitComplete(unitId)) return;
      try {
        seedUnitIntoReview(unitId, words);
      } catch {
        // A blocked or corrupt store must not break the lesson page.
      }
    };

    seed();
    return onUnitCompleted((completedUnitId) => {
      if (completedUnitId === unitId) seed();
    });
  }, [unitId, words]);

  return null;
}
