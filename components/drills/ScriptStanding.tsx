"use client";

import type { ReactNode } from "react";

import type { ScriptProgress } from "@/lib/drills/local-log";

export const DRILL_PRIMARY =
  "inline-flex items-center justify-center rounded-chip bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50";
export const DRILL_SECONDARY =
  "inline-flex items-center justify-center rounded-chip border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-secondary disabled:opacity-50";

/**
 * The persistent half of a character drill.
 *
 * The number is read from the practice log rather than held in the drill, so it
 * survives a closed tab, and it is expressed against the milestone's own bar
 * rather than against "how well did this set go" — a set of twenty cannot say
 * anything about a hundred-character claim.
 */
export function ScriptStanding({
  progress,
  required,
  pass,
  what,
  note,
}: {
  progress: ScriptProgress | null;
  required: number;
  pass: number;
  /** "characters read", "characters taken apart". */
  what: string;
  /** What the milestone asks for, shown when the bar is met. */
  note: ReactNode;
}) {
  if (!progress) {
    return (
      <p className="rounded-chip border border-border bg-card p-3 text-xs text-muted-foreground">
        Reading your local practice log…
      </p>
    );
  }

  const percent = Math.round(progress.rate * 100);
  const met = progress.characters >= required && progress.rate >= pass;
  // One string rather than JSX fragments: adjacent text nodes render fine but
  // read as "character s" to anything that serialises the accessibility tree.
  const headline =
    progress.characters > 0
      ? `${progress.characters} of ${required} ${what}, ${percent}% right`
      : `${progress.characters} of ${required} ${what}`;
  const remaining = `${progress.missing} more distinct ${
    progress.missing === 1 ? "character" : "characters"
  } before this can be judged. A character answered twice is counted once, at your latest answer.`;

  return (
    <div className="rounded-chip border border-border bg-card p-3">
      <p className="text-sm font-medium">{headline}</p>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
        {met ? (
          note
        ) : progress.missing > 0 ? (
          remaining
        ) : (
          `Enough characters tested, but the bar is ${Math.round(
            pass * 100,
          )}%. It will not be recorded until the rate clears that, and re-testing the same characters is the slow way to move it.`
        )}
      </p>
    </div>
  );
}