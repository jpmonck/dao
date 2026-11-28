"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { FastItem } from "@/lib/listening/fast";
import {
  FAST_MAX_PER_SEGMENT,
  FAST_POINT,
  fastRatio,
  fastVerdict,
} from "@/lib/listening/fast-shared";
import { readPracticeLog, recordPracticeAttempt } from "@/lib/drills/local-log";
import { cn } from "@/lib/utils";

/**
 * Hear a segment at natural speed, type how many syllables it had.
 *
 * Nothing about the text is shown until the last segment is counted, and the six
 * counts are entered before any of them is checked: revealing segment three's
 * answer would let the listener calibrate segments four to six from it.
 *
 * A count is a weak piece of evidence on its own — it says where the boundaries
 * were heard, not what the words meant — so the result states what it measured.
 * What it cannot be is faked by a lucky guess: the bar is the sum of six errors
 * against the sum of six counts.
 */

export interface FastSegmentCard {
  id: string;
  audio: string;
}

export interface SyllableCountDrillProps {
  item: FastItem;
}

const PRIMARY =
  "inline-flex items-center justify-center rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-50";

export function SyllableCountDrill({ item }: SyllableCountDrillProps) {
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState(false);
  const [saved, setSaved] = useState(0);
  const resultRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const seen = new Set<string>();
    for (const attempt of readPracticeLog()) {
      if (attempt.kind !== "listening" || attempt.point !== FAST_POINT) continue;
      if (attempt.exerciseId?.startsWith(`${item.id}-`)) seen.add(attempt.exerciseId);
    }
    setSaved(seen.size);
  }, [item.id]);

  const entered = item.segments.filter((segment) => counts[segment.id]?.trim()).length;

  const error = item.segments.reduce((total, segment) => {
    const raw = Number(counts[segment.id]);
    if (!Number.isFinite(raw)) return total;
    return total + Math.abs(Math.round(raw) - segment.syllables);
  }, 0);

  const ratio = fastRatio(item.syllables, error);
  const verdict = fastVerdict(item.syllables, error);

  const submit = useCallback(() => {
    if (checked) return;
    setChecked(true);
    // One row per segment, with the verdict of that segment alone: an item-level
    // row would let a re-count improve the total without the log showing which
    // segment changed.
    for (const segment of item.segments) {
      const raw = Number(counts[segment.id]);
      if (!Number.isFinite(raw)) continue;
      const delta = Math.abs(Math.round(raw) - segment.syllables);
      const tolerance = Math.max(1, Math.round(segment.syllables * 0.1));
      recordPracticeAttempt({
        at: new Date().toISOString(),
        kind: "listening",
        band: 4,
        correct: delta <= tolerance,
        point: FAST_POINT,
        exerciseId: segment.id,
        syllables: segment.syllables,
        syllablesCounted: Math.round(raw),
      });
    }
    requestAnimationFrame(() => resultRef.current?.focus());
  }, [checked, counts, item.segments]);

  const restart = () => {
    setChecked(false);
    setCounts({});
  };

  return (
    <section aria-label="Counting syllables in fast speech" className="w-full">
      <article className="rounded-xl border border-border bg-card p-4 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold">{item.title}</h2>
          <span className="text-xs text-muted-foreground">
            {item.segments.length} segments ·{" "}
            {item.seconds ? `${Math.round(item.seconds)} seconds` : "about half a minute"}
          </span>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{item.setting}</p>
        <p className="mt-2 text-xs text-muted-foreground">
          {saved} of {item.segments.length} segments counted before. Play each segment as often as you
          like — replaying is not cheating, it is the skill — then type how many syllables you counted.
          Nothing is revealed until all six are entered.
        </p>
      </article>

      <article aria-labelledby="segment-list" className="mt-4 rounded-xl border border-border bg-card p-4 sm:p-6">
        <h2 id="segment-list" className="text-base font-semibold">
          How many syllables?
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          One character is one syllable, so the count is the number of characters you heard, not the
          number of words.
        </p>

        <ol className="mt-3 space-y-3">
          {item.segments.map((segment, index) => {
            const value = counts[segment.id] ?? "";
            const number = Number(value);
            const delta = value.trim() ? Math.abs(Math.round(number) - segment.syllables) : null;
            const tolerance = Math.max(1, Math.round(segment.syllables * 0.1));
            const within = delta !== null && delta <= tolerance;
            const inputId = `count-${segment.id}`;
            return (
              <li key={segment.id} className="rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm font-medium">Segment {index + 1}</p>
                  <audio
                    src={segment.audio}
                    controls
                    preload="metadata"
                    aria-label={`Segment ${index + 1}`}
                    className="h-9 w-full max-w-xs"
                  />
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <label htmlFor={inputId} className="text-xs text-muted-foreground">
                    Syllables heard
                  </label>
                  <input
                    id={inputId}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={FAST_MAX_PER_SEGMENT}
                    value={value}
                    disabled={checked}
                    onChange={(event) =>
                      setCounts((previous) => ({ ...previous, [segment.id]: event.target.value }))
                    }
                    className="w-20 rounded-md border border-border bg-background px-2 py-1 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:opacity-70"
                  />
                  {checked ? (
                    <span
                      className={cn(
                        "text-xs font-medium",
                        within ? "text-emerald-700 dark:text-emerald-400" : "text-destructive",
                      )}
                    >
                      {segment.syllables} heard · {delta === 0 ? "exact" : `${delta} out`}
                    </span>
                  ) : null}
                </div>
                {checked ? (
                  <p lang="zh-Hans" className="mt-1 text-xs text-muted-foreground">
                    {segment.hanzi}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ol>
      </article>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {entered} of {item.segments.length} counted
        </p>
        <button
          type="button"
          className={PRIMARY}
          disabled={entered < item.segments.length || checked}
          onClick={submit}
        >
          {checked ? "Checked" : "Check the counts"}
        </button>
      </div>

      {checked ? (
        <article aria-labelledby="count-result" className="mt-4 rounded-xl border border-border bg-card p-4 sm:p-6">
          <h2 id="count-result" ref={resultRef} tabIndex={-1} className="text-lg font-semibold outline-none">
            {verdict === "pass"
              ? "Within 10% — bar met"
              : verdict === "fail"
                ? "Far out — well past 30%"
                : "Between the bars — not judged"}
          </h2>
          <p className="mt-2 text-sm">
            {item.syllables} syllables in all; your total was {error} out, {Math.round(ratio * 100)}%.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            {verdict === "pass"
              ? `sound.fast-speech asks for a thirty-second clip shadowed with the syllable count matched within 10%, and ${Math.round(ratio * 100)}% is that. Shadowing itself was not checked — nothing was recorded of your voice — so this is the counting half: you heard where the boundaries were.`
              : verdict === "fail"
                ? "Thirty per cent out is not a slow reader's error, it is a listener counting words or estimating from the length of the clip. That is a real falsification of segmenting fast speech, whatever the vocabulary."
                : "Ten per cent is the bar and thirty is the floor; between them nothing is recorded. Being twenty syllables out of a hundred and twenty is a near miss, not an absence."}
          </p>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            What this cannot measure: syllable counting is where segmentation fails first, but it is
            not comprehension. A listener could count correctly and understand nothing, and the atlas
            records only what the six counts say.
          </p>
          <div className="mt-5">
            <button type="button" className={PRIMARY} onClick={restart}>
              Count again
            </button>
          </div>
        </article>
      ) : null}
    </section>
  );
}
