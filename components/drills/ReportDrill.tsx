"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { ReportItem } from "@/lib/reading/reports";
import { REPORT_POINT, reportVerdict } from "@/lib/reading/reports-shared";
import { readPracticeLog, recordPracticeAttempt } from "@/lib/drills/local-log";
import { cn } from "@/lib/utils";

/**
 * Read a news report, then answer ten questions with the report off the screen.
 *
 * The text is visible only during the reading phase, and hiding it is the whole
 * design: with the report still up, every question is a search rather than a
 * reading check. Nothing is timed — the milestone names comprehension, not speed,
 * and a reader who needs four minutes has not failed anything the milestone says.
 *
 * Two phases rather than one long page, because the phase boundary is the only
 * thing that stops a reader scrolling back up mid-question.
 */

export interface ReportDrillProps {
  item: ReportItem;
}

type Phase = "read" | "questions" | "done";

const OPTION =
  "flex w-full items-start justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-default";
const PRIMARY =
  "inline-flex items-center justify-center rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

export function ReportDrill({ item }: ReportDrillProps) {
  const [phase, setPhase] = useState<Phase>("read");
  const [index, setIndex] = useState(0);
  const [choice, setChoice] = useState<number | null>(null);
  const [answers, setAnswers] = useState<boolean[]>([]);
  const [saved, setSaved] = useState(0);
  const headingRef = useRef<HTMLParagraphElement>(null);
  const resultRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const seen = new Set<string>();
    for (const attempt of readPracticeLog()) {
      if (attempt.kind !== "reading" || attempt.point !== REPORT_POINT) continue;
      if (attempt.exerciseId?.startsWith(`${item.id}.q.`)) seen.add(attempt.exerciseId);
    }
    setSaved(seen.size);
  }, [item.id]);

  useEffect(() => {
    if (phase === "questions") headingRef.current?.focus();
    if (phase === "done") resultRef.current?.focus();
  }, [phase, index]);

  const question = phase === "questions" ? item.questions[index] : undefined;
  const correct = answers.filter(Boolean).length;
  const verdict = reportVerdict(correct);

  const choose = useCallback(
    (optionIndex: number) => {
      if (!question || choice !== null) return;
      const isCorrect = optionIndex === question.answer;
      setChoice(optionIndex);
      setAnswers((previous) => [...previous, isCorrect]);
      recordPracticeAttempt({
        at: new Date().toISOString(),
        kind: "reading",
        band: 4,
        correct: isCorrect,
        point: REPORT_POINT,
        exerciseId: `${item.id}.q.${index + 1}`,
      });
    },
    [choice, index, item.id, question],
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
      <section aria-label="News report" className="w-full">
        <article className="rounded-xl border border-border bg-card p-4 sm:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold">{item.title}</h2>
            <span className="text-xs text-muted-foreground">{item.characters} characters</span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{item.summary}</p>
          <p lang="zh-Hans" className="mt-3 whitespace-pre-line text-base leading-loose">
            {item.hanzi}
          </p>
          <p className="mt-3 text-xs text-muted-foreground">
            {saved} of {item.questions.length} questions answered on this report before. Read it as
            often as you like; once you start the questions the report comes off the screen.
          </p>
          <div className="mt-4 flex justify-end">
            <button type="button" className={PRIMARY} onClick={() => setPhase("questions")}>
              I have read it — start the questions
            </button>
          </div>
        </article>
      </section>
    );
  }

  if (phase === "questions" && question) {
    return (
      <section aria-label="Report comprehension" className="w-full">
        <article aria-labelledby="report-question" className="rounded-xl border border-border bg-card p-4 sm:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p
              id="report-question"
              ref={headingRef}
              tabIndex={-1}
              className="text-xs uppercase tracking-wide text-muted-foreground outline-none"
            >
              Question {index + 1} of {item.questions.length}
            </p>
            <span className="text-xs text-muted-foreground">report hidden</span>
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
      </section>
    );
  }

  return (
    <section aria-label="Report comprehension result" className="w-full">
      <article aria-labelledby="report-result" className="rounded-xl border border-border bg-card p-4 sm:p-6">
        <h2 id="report-result" ref={resultRef} tabIndex={-1} className="text-lg font-semibold outline-none">
          {verdict === "pass"
            ? "Report read — bar met"
            : verdict === "fail"
              ? "Well below the bar"
              : "Between the bars — not judged"}
        </h2>
        <p className="mt-2 text-sm">
          {correct} of {item.questions.length} questions right.
        </p>
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
          {verdict === "pass"
            ? "reading.news asks for a 400-character report summarised with 85% of its key facts, and nine of ten facts is that. The summary itself was not written — this drill asks the facts instead, so a pass is proof that the report was understood, not that a five-sentence summary would be well made."
            : verdict === "fail"
              ? "Six or fewer of ten is at or near chance on facts stated outright, which is a real falsification: the report was not read, whatever the reason. The answers and the text are below, so this report is now for study."
              : "Neither the pass bar (nine of ten) nor the fail floor (six or fewer) was reached, so nothing is recorded. Seven or eight is a near miss, not an absence."}
        </p>

        <details className="mt-4" open>
          <summary className="cursor-pointer text-sm font-medium">The report and the answers</summary>
          <p lang="zh-Hans" className="mt-2 whitespace-pre-line text-base leading-relaxed">
            {item.hanzi}
          </p>
          <ul className="mt-3 grid gap-2 text-sm">
            {item.questions.map((entry, position) => (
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

        <details className="mt-3">
          <summary className="cursor-pointer text-sm font-medium">Translation</summary>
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
