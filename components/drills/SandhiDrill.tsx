"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  SANDHI_POINT,
  TONE_NAMES,
  formatTones,
  gradeSandhi,
  type SandhiGrade,
} from "@/lib/drills/sandhi-grade";
import type { SandhiItem } from "@/lib/drills/sandhi";
import { readPracticeLog, recordPracticeAttempt } from "@/lib/drills/local-log";
import { cn } from "@/lib/utils";

/**
 * Hear an eight-syllable phrase at natural speed, write down its tones.
 *
 * The audio can be replayed as often as the learner likes. The milestone says
 * "at natural speed", not "once" — a second listen is what a person following
 * television does with the remote, and forbidding it would measure memory.
 *
 * The recorded phrase is not shown until after the answer. The gloss is shown
 * with it, so a near miss is diagnosable rather than just a number.
 */

export interface SandhiDrillProps {
  items: SandhiItem[];
}

const OPTION =
  "flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-default";
const PRIMARY =
  "inline-flex items-center justify-center rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

function useSaved(point: string, ids: ReadonlySet<string>): number {
  const [saved, setSaved] = useState(0);
  useEffect(() => {
    const seen = new Set<string>();
    for (const attempt of readPracticeLog()) {
      if (attempt.kind !== "listening" || attempt.point !== point) continue;
      if (attempt.exerciseId && ids.has(attempt.exerciseId)) seen.add(attempt.exerciseId);
    }
    setSaved(seen.size);
  }, [ids, point]);
  return saved;
}

export function SandhiDrill({ items }: SandhiDrillProps) {
  const total = items.length;
  const [index, setIndex] = useState(0);
  const [choice, setChoice] = useState<number | null>(null);
  const [result, setResult] = useState<SandhiGrade | null>(null);
  const [session, setSession] = useState<Array<{ id: string; correct: boolean; distance: number | null }>>([]);
  const [plays, setPlays] = useState(0);

  const ids = useMemo(() => new Set(items.map((item) => item.id)), [items]);
  const saved = useSaved(SANDHI_POINT, ids);

  const audioRef = useRef<HTMLAudioElement>(null);
  const headingRef = useRef<HTMLParagraphElement>(null);

  const finished = index >= total;
  const item = finished ? undefined : items[index];
  const answered = session.length;
  const correctCount = session.filter((entry) => entry.correct).length;

  useEffect(() => {
    if (item) setPlays(0);
  }, [item]);

  const play = () => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = 0;
    void audio.play();
    setPlays((value) => value + 1);
  };

  const choose = useCallback(
    (optionIndex: number) => {
      if (!item || result) return;
      const graded = gradeSandhi(item, optionIndex);
      setChoice(optionIndex);
      setResult(graded);
      recordPracticeAttempt({
        at: new Date().toISOString(),
        kind: "listening",
        band: 3,
        correct: graded.correct,
        point: SANDHI_POINT,
        exerciseId: item.id,
      });
      setSession((previous) => [
        ...previous,
        { id: item.id, correct: graded.correct, distance: graded.distance },
      ]);
    },
    [item, result],
  );

  const next = () => {
    setChoice(null);
    setResult(null);
    setIndex((value) => value + 1);
  };

  if (total === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">
        No phrase has audio yet. Run <code>pnpm audio:sandhi</code> to record the set.
      </p>
    );
  }

  if (finished) {
    const rate = correctCount / Math.max(1, answered);
    return (
      <section aria-labelledby="sandhi-summary" className="w-full">
        <div className="rounded-xl border border-border bg-card p-4 sm:p-6">
          <h2 id="sandhi-summary" tabIndex={-1} className="text-lg font-semibold outline-none">
            Set complete
          </h2>
          <p className="mt-2 text-sm">
            {correctCount} of {answered} phrases transcribed exactly ({Math.round(rate * 100)}%).
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            The milestone&apos;s bar is 75% of twelve. This drill deliberately leaves out third-tone
            sandhi and the 一/不 shifts, so even a perfect score here cannot clear it — only rule it
            out. See the note above the set.
          </p>
          <ul className="mt-4 divide-y divide-border text-sm">
            {session.map((entry, position) => (
              <li key={`${entry.id}-${position}`} className="flex items-center justify-between gap-3 py-2">
                <span>{entry.id}</span>
                <span className="text-xs text-muted-foreground">
                  {entry.correct
                    ? "exact"
                    : entry.distance === null
                      ? "no answer"
                      : `${entry.distance} syllable${entry.distance === 1 ? "" : "s"} off`}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-5">
            <button type="button" className={PRIMARY} onClick={() => setIndex(0)}>
              Start over
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (!item) return null;

  return (
    <section aria-label="Connected-speech tone transcription" className="w-full">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p ref={headingRef} tabIndex={-1} className="text-sm font-medium outline-none">
          Phrase {index + 1} of {total}
        </p>
        <p className="text-sm text-muted-foreground">{saved} of {total} transcribed before</p>
      </div>

      <div className="mt-3 rounded-xl border border-border bg-card p-4 sm:p-6">
        <audio ref={audioRef} src={item.audio} preload="auto" />

        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={play} className={PRIMARY}>
            {plays === 0 ? "Play phrase" : "Play again"}
          </button>
          <p className="text-xs text-muted-foreground">
            Eight syllables, natural speed. Replay as often as you like — the bar is hearing all
            eight, not remembering them.
          </p>
        </div>

        <p className="mt-5 text-xs uppercase tracking-wide text-muted-foreground">
          Which tone sequence do you hear?
        </p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {item.options.map((option, optionIndex) => {
            const isAnswer = optionIndex === item.answerIndex;
            const isChoice = optionIndex === choice;
            return (
              <button
                key={option.join("-")}
                type="button"
                onClick={() => choose(optionIndex)}
                disabled={Boolean(result)}
                className={cn(
                  OPTION,
                  !result && "border-border bg-background hover:bg-secondary",
                  result && isAnswer
                    ? "border-emerald-600/60 bg-emerald-50 text-emerald-950 dark:border-emerald-500/60 dark:bg-emerald-950/40 dark:text-emerald-100"
                    : null,
                  result && isChoice && !isAnswer ? "border-destructive/60 bg-destructive/10" : null,
                  result && !isAnswer && !isChoice && "opacity-60",
                )}
              >
                <span className="font-mono text-base tabular-nums">{formatTones(option)}</span>
                {result && isChoice ? (
                  <span className="shrink-0 text-xs font-medium">{isAnswer ? "right" : "your choice"}</span>
                ) : null}
              </button>
            );
          })}
        </div>

        <p className="mt-3 text-xs text-muted-foreground">
          1 {TONE_NAMES[1]} · 2 {TONE_NAMES[2]} · 3 {TONE_NAMES[3]} · 4 {TONE_NAMES[4]} · 0{" "}
          {TONE_NAMES[0]}
        </p>

        <div aria-live="polite" aria-atomic="true" role="status">
          {result ? (
            <div
              className={cn(
                "mt-4 rounded-lg border p-3",
                result.correct
                  ? "border-emerald-600/40 bg-emerald-50 text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-950/30 dark:text-emerald-100"
                  : "border-destructive/40 bg-destructive/5",
              )}
            >
              <p className="text-sm font-semibold">
                {result.correct
                  ? "Exact"
                  : result.distance === null
                    ? "No answer"
                    : `Off by ${result.distance} syllable${result.distance === 1 ? "" : "s"}`}
              </p>
              <p className="mt-1 text-sm">
                <span lang="zh-Hans" className="text-base font-medium">
                  {item.hanzi}
                </span>{" "}
                · <span className="font-mono">{formatTones(item.tones)}</span>
              </p>
              <p className="mt-1 text-xs text-muted-foreground">{item.gloss}</p>
            </div>
          ) : null}
        </div>

        {result ? (
          <div className="mt-4 flex justify-end">
            <button type="button" onClick={next} className={PRIMARY}>
              {index + 1 >= total ? "See summary" : "Next phrase"}
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
