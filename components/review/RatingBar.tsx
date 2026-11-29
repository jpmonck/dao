"use client";

import { useEffect, useMemo, useRef } from "react";

import { formatInterval } from "@/lib/review/session";
import {
  nextInterval,
  type FsrsCard,
  type Rating,
} from "@/lib/spaced-repetition";

export interface RatingBarProps {
  card: FsrsCard;
  /** False until the answer is revealed. */
  enabled: boolean;
  /** True while an answer is being saved. */
  busy?: boolean;
  onRate: (rating: Rating) => void;
}

const RATING_ORDER: readonly Rating[] = [1, 2, 3, 4];

const RATING_STYLES: Record<Rating, string> = {
  1: "hover:border-destructive/60 hover:bg-destructive/5",
  2: "hover:border-border hover:bg-accent",
  3: "hover:border-primary/60 hover:bg-primary/5",
  4: "hover:border-primary/60 hover:bg-primary/5",
};

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

/**
 * Four rating buttons with the interval each rating would produce. Disabled
 * until the learner has seen the answer; keys 1-4 rate from anywhere on the
 * page.
 */
export function RatingBar({ card, enabled, busy, onRate }: RatingBarProps) {
  const groupRef = useRef<HTMLDivElement>(null);
  const preview = useMemo(() => nextInterval(card), [card]);
  const interactive = enabled && !busy;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!interactive) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      if (event.key !== "1" && event.key !== "2" && event.key !== "3" && event.key !== "4") {
        return;
      }
      event.preventDefault();
      onRate(Number(event.key) as Rating);
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [interactive, onRate]);

  useEffect(() => {
    if (interactive) groupRef.current?.focus({ preventScroll: true });
  }, [interactive]);

  return (
    <div className="space-y-2">
      <div
        ref={groupRef}
        role="group"
        aria-label="Rate how well you recalled this card"
        tabIndex={-1}
        className="grid grid-cols-2 gap-2 focus:outline-none sm:grid-cols-4"
      >
        {RATING_ORDER.map((rating) => {
          const entry = preview[rating];
          const interval = formatInterval(entry.intervalDays);
          return (
            <button
              key={rating}
              type="button"
              disabled={!interactive}
              onClick={() => onRate(rating)}
              aria-keyshortcuts={String(rating)}
              className={`flex min-h-11 flex-col items-start justify-center gap-0.5 rounded-chip border border-border bg-card px-3 py-2 text-left text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 ${RATING_STYLES[rating]}`}
            >
              <span>{entry.label}</span>
              <span className="text-xs font-normal text-muted-foreground">
                {interval}
              </span>
            </button>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        {enabled
          ? "Press 1-4 to rate. The interval under each rating is when the card comes back."
          : "Reveal the answer to rate this card."}
      </p>
    </div>
  );
}
