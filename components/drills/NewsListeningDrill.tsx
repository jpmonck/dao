"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { BroadcastItem } from "@/lib/listening/news";
import {
  NEWS_LISTEN_POINT,
  NEWS_LISTEN_QUESTIONS,
  newsListenVerdict,
} from "@/lib/listening/news-shared";
import { readPracticeLog, recordPracticeAttempt } from "@/lib/drills/local-log";
import { cn } from "@/lib/utils";

/**
 * Six questions on an unbroken two-minute bulletin.
 *
 * The transcript is not in the DOM until every question is answered: rendering
 * it hidden would still let a determined reader find it, and the milestone's
 * whole claim is "no transcript". The player is one audio element with play,
 * pause and a scrubber — pausing to check a word is not a transcript, and
 * forbidding it would measure working memory.
 *
 * Playback is logged nowhere. Only the six answers are evidence; a time-on-page
 * number would tempt the atlas into treating "listened for 114 seconds" as
 * comprehension.
 */

export interface NewsListeningDrillProps {
  item: BroadcastItem;
}

const OPTION =
  "flex w-full items-start justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-default";
const PRIMARY =
  "inline-flex items-center justify-center rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

function useSaved(prefix: string): number {
  const [saved, setSaved] = useState(0);
  useEffect(() => {
    const seen = new Set<string>();
    for (const attempt of readPracticeLog()) {
      if (attempt.kind !== "listening" || attempt.point !== NEWS_LISTEN_POINT) continue;
      if (attempt.exerciseId?.startsWith(prefix)) seen.add(attempt.exerciseId);
    }
    setSaved(seen.size);
  }, [prefix]);
  return saved;
}

export function NewsListeningDrill({ item }: NewsListeningDrillProps) {
  const [index, setIndex] = useState(0);
  const [choice, setChoice] = useState<number | null>(null);
  const [answers, setAnswers] = useState<Array<{ index: number; correct: boolean }>>([]);
  const done = index >= item.questions.length;

  const prefix = `${item.id}.q.`;
  const saved = useSaved(prefix);
  const headingRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, [index]);

  const question = done ? undefined : item.questions[index];
  const answeredCorrect = answers.filter((entry) => entry.correct).length;

  const choose = useCallback(
    (optionIndex: number) => {
      if (!question || choice !== null) return;
      const correct = optionIndex === question.answer;
      setChoice(optionIndex);
      setAnswers((previous) => [...previous, { index, correct }]);
      recordPracticeAttempt({
        at: new Date().toISOString(),
        kind: "listening",
        band: 4,
        correct,
        point: NEWS_LISTEN_POINT,
        exerciseId: `${item.id}.q.${index + 1}`,
      });
    },
    [choice, index, item.id, question],
  );

  const next = () => {
    setChoice(null);
    setIndex((value) => value + 1);
  };

  const verdict = newsListenVerdict(answeredCorrect);

  return (
    <section aria-label="News bulletin comprehension" className="w-full">
      <article className="rounded-xl border border-border bg-card p-4 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="news-listen-title" className="text-lg font-semibold">
            {item.title}
          </h2>
          <span className="text-xs text-muted-foreground">
            {item.seconds ? `${Math.round(item.seconds)} seconds` : "about two minutes"} · no
            transcript
          </span>
        </div>

        <audio
          className="mt-3 w-full"
          src={item.audio}
          controls
          preload="metadata"
          aria-describedby="news-listen-hint"
        />
        <p id="news-listen-hint" className="mt-2 text-xs text-muted-foreground">
          One unbroken bulletin read at natural speed. Pause and replay as much as you like; the
          transcript appears only after the sixth question.
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          {saved} of {NEWS_LISTEN_QUESTIONS} questions answered on this bulletin before.
        </p>
      </article>

      {done ? (
        <article aria-labelledby="news-listen-result" className="mt-4 rounded-xl border border-border bg-card p-4 sm:p-6">
          <h2 id="news-listen-result" className="text-lg font-semibold">
            {verdict === "pass"
              ? "Six questions answered — bar met"
              : verdict === "fail"
                ? "Well below the bar"
                : "Between the bars — not judged"}
          </h2>
          <p className="mt-2 text-sm">
            {answeredCorrect} of {item.questions.length} correct.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            {verdict === "pass"
              ? "listening.news asks for six questions on an unseen two-minute broadcast with no transcript, and five of six is that. This is one bulletin; the milestone does not name a duration of study, and a single bulletin is one observation, not a habit."
              : verdict === "fail"
                ? "Two or fewer of six is a real falsification: the broadcast was not followed, whatever the reason. The transcript below is for study, not another attempt — the answers to this bulletin are now on the page."
                : "Neither the pass bar (five of six) nor the fail floor (two or fewer) was reached, so nothing is recorded. A near miss is not a claim that the capability is absent."}
          </p>

          <details className="mt-4">
            <summary className="cursor-pointer text-sm font-medium">Transcript and answers</summary>
            <p lang="zh-Hans" className="mt-2 whitespace-pre-line text-base leading-relaxed">
              {item.hanzi}
            </p>
            <ul className="mt-3 grid gap-2 text-sm">
              {item.questions.map((question, position) => (
                <li key={question.prompt} className="rounded-lg border border-border p-2">
                  <p className="font-medium">{question.prompt}</p>
                  <p className="text-xs text-muted-foreground">
                    {question.options[question.answer]}
                    {answers[position]?.correct ? " · you had it" : " · missed"}
                  </p>
                  <p lang="zh-Hans" className="mt-1 text-xs">
                    {question.because}
                  </p>
                </li>
              ))}
            </ul>
          </details>

          <div className="mt-5">
            <button
              type="button"
              className={PRIMARY}
              onClick={() => {
                setIndex(0);
                setChoice(null);
                setAnswers([]);
              }}
            >
              Listen again
            </button>
          </div>
        </article>
      ) : question ? (
        <article aria-labelledby="news-listen-question" className="mt-4 rounded-xl border border-border bg-card p-4 sm:p-6">
          <p
            id="news-listen-question"
            ref={headingRef}
            tabIndex={-1}
            className="text-xs uppercase tracking-wide text-muted-foreground outline-none"
          >
            Question {index + 1} of {item.questions.length}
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
                {index + 1 >= item.questions.length ? "See result" : "Next question"}
              </button>
            </div>
          ) : null}
        </article>
      ) : null}
    </section>
  );
}
