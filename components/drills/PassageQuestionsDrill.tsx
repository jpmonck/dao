"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { readPracticeLog, recordPracticeAttempt } from "@/lib/drills/local-log";
import { cn } from "@/lib/utils";
import { isChineseText } from "@/lib/content/pinyin";

/**
 * Read a passage, then answer questions with the passage off the screen.
 *
 * The shared shell behind the news report (`reading.news`) and the classical
 * register essay (`grammar.formal`). Both are claims about *reading a text*, so
 * the thing that makes either of them honest is the phase boundary: the passage is
 * rendered while reading and gone while answering. Leaving it up turns every
 * question into a string search, and nothing is timed, because neither milestone
 * names a speed.
 *
 * What this cannot do is check a paraphrase or a summary. It asks the questions it
 * can mark, and the copy each caller supplies says which part of the milestone was
 * left out.
 */

export interface PassageQuestion {
  prompt: string;
  options: string[];
  answer: number;
  /** The clause of the passage that settles it. Shown after answering. */
  because: string;
  /** Optional explanation shown instead of the quote, e.g. why a pattern traps. */
  note?: string;
}

export interface Passage {
  id: string;
  title: string;
  summary: string;
  hanzi: string;
  en: string;
  questions: PassageQuestion[];
}

export interface PassageCopy {
  /** What the reading button says. */
  start: string;
  /** The label on the results list. */
  answers: string;
  translation: string;
  /** Screens the middle band: neither bar reached. */
  between: string;
  pass: string;
  fail: string;
  /** Shown under the title while reading. */
  hint: string;
}

export interface PassageQuestionsDrillProps {
  item: Passage;
  /** Practice-log point, e.g. `report.comprehend`. */
  point: string;
  band: number;
  passAt: number;
  failAt: number;
  copy: PassageCopy;
  /** Small right-aligned fact about the passage, e.g. "398 characters". */
  meta: string;
}

type Phase = "read" | "questions" | "done";

const OPTION =
  "flex w-full items-start justify-between gap-3 rounded-chip border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-default";
const PRIMARY =
  "inline-flex items-center justify-center rounded-chip bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

export function PassageQuestionsDrill({
  item,
  point,
  band,
  passAt,
  failAt,
  copy,
  meta,
}: PassageQuestionsDrillProps) {
  const [phase, setPhase] = useState<Phase>("read");
  const [index, setIndex] = useState(0);
  const [choice, setChoice] = useState<number | null>(null);
  const [answers, setAnswers] = useState<boolean[]>([]);
  const [saved, setSaved] = useState(0);
  const headingRef = useRef<HTMLParagraphElement>(null);
  const resultRef = useRef<HTMLHeadingElement>(null);
  const nextRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const seen = new Set<string>();
    for (const attempt of readPracticeLog()) {
      if (attempt.kind !== "reading" || attempt.point !== point) continue;
      if (attempt.exerciseId?.startsWith(`${item.id}.q.`)) seen.add(attempt.exerciseId);
    }
    setSaved(seen.size);
  }, [item.id, point]);

  useEffect(() => {
    if (phase === "questions") headingRef.current?.focus();
    if (phase === "done") resultRef.current?.focus();
  }, [phase, index]);

  /*
   * Answering disables every option, and a disabled button cannot hold focus:
   * the keyboard would fall to <body> between questions. The next control is
   * the way on.
   */
  useEffect(() => {
    if (choice !== null) nextRef.current?.focus({ preventScroll: true });
  }, [choice]);

  const question = phase === "questions" ? item.questions[index] : undefined;
  const correct = answers.filter(Boolean).length;
  const verdict: "pass" | "fail" | "unjudged" =
    correct >= passAt ? "pass" : correct <= failAt ? "fail" : "unjudged";

  const choose = useCallback(
    (optionIndex: number) => {
      if (!question || choice !== null) return;
      const isCorrect = optionIndex === question.answer;
      setChoice(optionIndex);
      setAnswers((previous) => [...previous, isCorrect]);
      recordPracticeAttempt({
        at: new Date().toISOString(),
        kind: "reading",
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
    if (index + 1 >= item.questions.length) {
      setPhase("done");
      return;
    }
    setIndex((value) => value + 1);
  };

  const restart = () => {
    setPhase("read");
    setIndex(0);
    setChoice(null);
    setAnswers([]);
  };

  if (phase === "read") {
    return (
      <section aria-label="Passage" className="w-full">
        <article className="rounded-panel border border-border bg-card p-4 sm:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 lang={isChineseText(item.title) ? "zh-CN" : undefined} className="text-lg font-semibold">{item.title}</h2>
            <span className="text-xs text-muted-foreground">{meta}</span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{item.summary}</p>
          <p lang="zh-Hans" className="mt-3 whitespace-pre-line text-base leading-loose">
            {item.hanzi}
          </p>
          <p className="mt-3 text-xs text-muted-foreground">
            {saved} of {item.questions.length} questions answered on this passage before. {copy.hint}
          </p>
          <div className="mt-4 flex justify-end">
            <button type="button" className={PRIMARY} onClick={() => setPhase("questions")}>
              {copy.start}
            </button>
          </div>
        </article>
      </section>
    );
  }

  if (phase === "questions" && question) {
    return (
      <section aria-label="Comprehension" className="w-full">
        <article aria-labelledby="passage-question" className="rounded-panel border border-border bg-card p-4 sm:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p
              id="passage-question"
              ref={headingRef}
              tabIndex={-1}
              className="text-xs uppercase tracking-wide text-muted-foreground outline-none"
            >
              Question {index + 1} of {item.questions.length}
            </p>
            <span className="text-xs text-muted-foreground">passage hidden</span>
          </div>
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
                      ? "border-success/60 bg-success/10 text-success"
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
              <div className="mt-3 rounded-chip border border-border bg-secondary/50 p-3 text-sm">
                <p lang="zh-Hans">{question.because}</p>
                {question.note ? <p className="mt-1 text-xs">{question.note}</p> : null}
              </div>
            ) : null}
          </div>

          {choice !== null ? (
            <div className="mt-4 flex justify-end">
              <button type="button" ref={nextRef} onClick={next} className={PRIMARY}>
                {index + 1 >= item.questions.length ? "See result" : "Next question"}
              </button>
            </div>
          ) : null}
        </article>
      </section>
    );
  }

  return (
    <section aria-label="Result" className="w-full">
      <article aria-labelledby="passage-result" className="rounded-panel border border-border bg-card p-4 sm:p-6">
        <h2 id="passage-result" ref={resultRef} tabIndex={-1} className="text-lg font-semibold outline-none">
          {verdict === "pass"
            ? "Bar met"
            : verdict === "fail"
              ? "Well below the bar"
              : "Between the bars — not judged"}
        </h2>
        <p className="mt-2 text-sm">
          {correct} of {item.questions.length} questions right.
        </p>
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
          {verdict === "pass" ? copy.pass : verdict === "fail" ? copy.fail : copy.between}
        </p>

        <details className="mt-4" open>
          <summary className="cursor-pointer py-1 text-sm font-medium">{copy.answers}</summary>
          <p lang="zh-Hans" className="mt-2 whitespace-pre-line text-base leading-relaxed">
            {item.hanzi}
          </p>
          <ul className="mt-3 grid gap-2 text-sm">
            {item.questions.map((entry, position) => (
              <li key={entry.prompt} className="rounded-chip border border-border p-2">
                <p className="font-medium">{entry.prompt}</p>
                <p className="text-xs text-muted-foreground">
                  {entry.options[entry.answer]}
                  {answers[position] ? " · you had it" : " · missed"}
                </p>
                <p lang="zh-Hans" className="mt-1 text-xs">
                  {entry.because}
                </p>
                {entry.note ? <p className="mt-1 text-xs text-muted-foreground">{entry.note}</p> : null}
              </li>
            ))}
          </ul>
        </details>

        <details className="mt-3">
          <summary className="cursor-pointer py-1 text-sm font-medium">{copy.translation}</summary>
          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
            {item.en}
          </p>
        </details>

        <div className="mt-5">
          <button type="button" className={PRIMARY} onClick={restart}>
            Read it again
          </button>
        </div>
      </article>
    </section>
  );
}
