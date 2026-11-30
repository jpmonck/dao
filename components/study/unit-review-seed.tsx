"use client";

import { useEffect } from "react";

import { isUnitComplete, onUnitCompleted } from "@/lib/hsk/local-progress";
import { seedUnitIntoReview, type ReviewWordSeed } from "@/lib/review/local";
import { recordUnitCompletion } from "@/lib/session/unit-clock";

/**
 * The one handoff from lesson completion to everything that follows it.
 *
 * Both ways a unit is completed — the audio lesson finishing and the explicit
 * "Mark unit complete" button — call `markUnitComplete`, which announces the
 * completion. This component is the only listener: it holds the unit's words
 * from the server render and turns the completion into FSRS cards, and it
 * records *when* the unit was finished so the session runner can tell today's
 * lesson from one finished last week. Nothing is rendered; it exists so the
 * review module and the session clock, not each completion UI, own the record.
 *
 * It also runs once on mount, which covers a unit completed before this handoff
 * existed (or one whose cards were deleted): reopening the unit restores the
 * cards without duplicating the ones already there. The completion clock is
 * deliberately *not* written on mount — a unit finished last month must not be
 * timestamped now and pass for today's work.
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
      if (completedUnitId !== unitId) return;
      recordUnitCompletion(completedUnitId);
      seed();
    });
  }, [unitId, words]);

  return null;
}
