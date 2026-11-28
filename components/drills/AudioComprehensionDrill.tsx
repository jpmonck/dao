"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { readPracticeLog, recordPracticeAttempt } from "@/lib/drills/local-log";
import { cn } from "@/lib/utils";

/**
 * Audio in, questions out: one recording, one sitting, one verdict.
 *
 * This is the shared shell behind the news bulletin (`listening.news`) and the
 * two-person conversation (`listening.dialogue`). They differ in length, voice
 * count and thresholds, and not at all in what makes the measurement honest, so
 * the honesty lives here once:
 *
 * - The transcript is not rendered until the last question is answered, and the
 *   player gives no line-by-line playback. It is not a secret: like every drill
 *   here, the item arrives with the page, so a learner who reads the page source
 *   can find the script and the answer key. These measurements are self-
 *   administered, and the record says what was clicked — the transcript below the
 *   fold is there so a second sitting is not mistaken for evidence.
 * - Playback logs nothing. A row per answer, and none for time spent listening:
 *   the atlas treats answers as evidence and listening time as nothing.
 * - Pause and replay are allowed. Forbidding them measures working memory, and
 *   the milestones do not ask for that.
 * - Nothing is recorded — not even a near miss — unless the caller's thresholds
 *   say something happened: a score between the bars writes no row at all.
 */

export interface AudioQuestion {
  prompt: string;
  options: string[];
  answer: number;
  /** The line of the recording that settles it, shown after answering. */
  because: string;
}

export interface AudioComprehensionItem {
  id: string;
  title: string;
  /** The transcript. Only rendered once every question is answered. */
  hanzi: string;
  audio: string;
  seconds: number | null;
}

export interface AudioComprehensionCopy {
  /** e.g. "two-minute bulletin" — used in the pass and fail records. */
  noun: string;
  hint: string;
  /** Shown under the audio element, before the first question. */
  setting?: string;
  pass: string;
  fail: string;
  between: string;
  transcriptLabel: string;
}

export interface AudioComprehensionDrillProps {
  item: AudioComprehensionItem;
  questions: readonly AudioQuestion[];
  /** Practice-log point, e.g. `news.listen`. */
  point: string;
  /** Practice-log band. */
  band: number;
  /** At or above this, the caller's pass copy is shown. */
  passAt: number;
  /** At or below this, the caller's fail copy is shown. */
  failAt: number;
  copy: AudioComprehensionCopy;
}

const OPTION =
  "flex w-full items-start justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-default";
const PRIMARY =
  "inline-flex items-center justify-center rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

export function AudioComprehensionDrill({
  item,
  questions,
  point,
  band,
  passAt,
  failAt,
  copy,
}: AudioComprehensionDrillProps) {
  const [index, setIndex] = useState(0);
  const [choice, setChoice] = useState<number | null>(null);
  const [answers, setAnswers] = useState<boolean[]>([]);
  const [saved, setSaved] = useState(0);
  const done = index >= questions.length;
  const headingRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const seen = new Set<string>();
    for (const attempt of readPracticeLog()) {
      if (attempt.kind !== "listening" || attempt.point !== point) continue;
      if (attempt.exerciseId?.startsWith(`${item.id}.q.`)) seen.add(attempt.exerciseId);
    }
    setSaved(seen.size);
  }, [item.id, point]);

  useEffect(() => {
    headingRef.current?.focus();
  }, [index]);

  const question = done ? undefined : questions[index];
  const correct = answers.filter(Boolean).length;

  const choose = useCallback(
    (optionIndex: number) => {
      if (!question || choice !== null) return;
      const isCorrect = optionIndex === question.answer;
      setChoice(optionIndex);
      setAnswers((previous) => [...previous, isCorrect]);
      recordPracticeAttempt({
        at: new Date().toISOString(),
        kind: "listening",
        band,
        correct: isCorrect,
        point,
        exerciseId: `${item.id}.q.${index + 1}`,
      });
    },
    [band, choice, index, item.id, point, question],
  );

  const next = () => {
    setChoice(null);
    setIndex((value) => value + 1);
  };

  const verdict: "pass" | "fail" | "unjudged" =
    correct >= passAt ? "pass" : correct <= failAt ? "fail" : "unjudged";

  const restart = () => {
    setIndex(0);
    setChoice(null);
    setAnswers([]);
  };

  return (
    <section aria-label="Listening comprehension" className="w-full">
      <article className="rounded-xl border border-border bg-card p-4 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold">{item.title}</h2>
          <span className="text-xs text-muted-foreground">
            {item.seconds ? `${Math.round(item.seconds)} seconds` : copy.noun} · no transcript
          </span>
        </div>

        {copy.setting ? (
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{copy.setting}</p>
        ) : null}

        <audio
          className="mt-3 w-full"
          src={item.audio}
          controls
          preload="metadata"
          aria-describedby="audio-drill-hint"
        />
        <p id="audio-drill-hint" className="mt-2 text-xs text-muted-foreground">
          {copy.hint}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          {saved} of {questions.length} questions answered on this recording before.
        </p>
      </article>

      {done ? (
        <article aria-labelledby="audio-drill-result" className="mt-4 rounded-xl border border-border bg-card p-4 sm:p-6">
          <h2 id="audio-drill-result" className="text-lg font-semibold">
            {verdict === "pass"
              ? "Bar met"
              : verdict === "fail"
                ? "Well below the bar"
                : "Between the bars — not judged"}
          </h2>
          <p className="mt-2 text-sm">
            {correct} of {questions.length} correct.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            {verdict === "pass" ? copy.pass : verdict === "fail" ? copy.fail : copy.between}
          </p>

          <details className="mt-4">
            <summary className="cursor-pointer text-sm font-medium">{copy.transcriptLabel}</summary>
            <p lang="zh-Hans" className="mt-2 whitespace-pre-line text-base leading-relaxed">
              {item.hanzi}
            </p>
            <ul className="mt-3 grid gap-2 text-sm">
              {questions.map((entry, position) => (
                <li key={entry.prompt} className="rounded-lg border border-border p-2">
                  <p className="font-medium">{entry.prompt}</p>
                  <p className="text-xs text-muted-foreground">
                    {entry.options[entry.answer]}
                    {answers[position] ? " · you had it" : " · missed"}
                  </p>
                  <p lang="zh-Hans" className="mt-1 text-xs">
                    {entry.because}
                  </p>
                </li>
              ))}
            </ul>
          </details>

          <div className="mt-5">
            <button type="button" className={PRIMARY} onClick={restart}>
              Listen again
            </button>
          </div>
        </article>
      ) : question ? (
        <article aria-labelledby="audio-drill-question" className="mt-4 rounded-xl border border-border bg-card p-4 sm:p-6">
          <p
            id="audio-drill-question"
            ref={headingRef}
            tabIndex={-1}
            className="text-xs uppercase tracking-wide text-muted-foreground outline-none"
          >
            Question {index + 1} of {questions.length}
          </p>
          <p className="mt-2 text-base font-medium">{question.prompt}</p>

          <div className="mt-3 grid gap-2">
            {question.options.map((option, optionIndex) => {
              const isAnswer = optionIndex === question.answer;
              const isChoice = optionIndex === choice;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => choose(optionIndex)}
                  disabled={choice !== null}
                  className={cn(
                    OPTION,
                    choice === null && "border-border bg-background hover:bg-secondary",
                    choice !== null && isAnswer
                      ? "border-emerald-600/60 bg-emerald-50 text-emerald-950 dark:border-emerald-500/60 dark:bg-emerald-950/40 dark:text-emerald-100"
                      : null,
                    choice !== null && isChoice && !isAnswer
                      ? "border-destructive/60 bg-destructive/10"
                      : null,
                    choice !== null && !isAnswer && !isChoice && "opacity-60",
                  )}
                >
                  <span>{option}</span>
                  {choice !== null && isChoice ? (
                    <span className="shrink-0 text-xs font-medium">
                      {isAnswer ? "right" : "your choice"}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <div aria-live="polite" aria-atomic="true" role="status">
            {choice !== null ? (
              <p className="mt-3 rounded-lg border border-border bg-secondary/50 p-3 text-sm">
                <span lang="zh-Hans">{question.because}</span>
              </p>
            ) : null}
          </div>

          {choice !== null ? (
            <div className="mt-4 flex justify-end">
              <button type="button" onClick={next} className={PRIMARY}>
                {index + 1 >= questions.length ? "See result" : "Next question"}
              </button>
            </div>
          ) : null}
        </article>
      ) : null}
    </section>
  );
}
