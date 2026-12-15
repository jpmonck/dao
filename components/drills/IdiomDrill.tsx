"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { IdiomQuestion } from "@/lib/culture/idioms";
import { IDIOM_FAIL, IDIOM_ITEMS, IDIOM_POINT, idiomVerdict } from "@/lib/culture/idioms-shared";
import { readPracticeLog, recordPracticeAttempt } from "@/lib/drills/local-log";
import { cn } from "@/lib/utils";

/**
 * Fifty sentences, each missing an idiom, each offering four real ones.
 *
 * This is a recognition drill and says so. The sentence has to be read closely —
 * which idiom fits depends on one clause — so it is closer to use than a gloss
 * match, but putting an idiom in a gap is not the same as reaching for it while
 * speaking, and the component never implies otherwise.
 *
 * Answering reveals the gloss and the whole sentence, which is where the learning
 * is: a wrong pick costs one tap and teaches the difference between 未雨绸缪 and
 * 亡羊补牢. Nothing is hidden, because there is no pass to protect — the evidence
 * rule can only ever write a failure.
 */

export interface IdiomDrillProps {
  questions: IdiomQuestion[];
}

const OPTION =
  "rounded-chip border px-2 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:cursor-default";
const PRIMARY =
  "inline-flex items-center justify-center rounded-chip bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-50";

export function IdiomDrill({ questions }: IdiomDrillProps) {
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [saved, setSaved] = useState(0);
  const resultRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const seen = new Set<string>();
    for (const attempt of readPracticeLog()) {
      if (attempt.point !== IDIOM_POINT) continue;
      if (attempt.exerciseId) seen.add(attempt.exerciseId);
    }
    setSaved(seen.size);
  }, []);

  const answer = useCallback((question: IdiomQuestion, optionIndex: number) => {
    const correct = optionIndex === question.answerIndex;
    setAnswers((previous) =>
      previous[question.id] === undefined ? { ...previous, [question.id]: optionIndex } : previous,
    );
    recordPracticeAttempt({
      at: new Date().toISOString(),
      kind: "reading",
      band: 2,
      correct,
      point: IDIOM_POINT,
      exerciseId: question.id,
    });
  }, []);

  const answered = Object.keys(answers).length;
  const correct = useMemo(
    () => questions.filter((question) => answers[question.id] === question.answerIndex).length,
    [answers, questions],
  );
  const verdict = idiomVerdict(correct, questions.length);

  const submit = () => {
    setSubmitted(true);
    requestAnimationFrame(() => resultRef.current?.focus());
  };

  const restart = () => {
    setAnswers({});
    setSubmitted(false);
  };

  return (
    <section aria-label="Chengyu bank" className="w-full">
      <article className="rounded-panel border border-border bg-card p-4 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold">Fifty idioms, fifty sentences</h2>
          <span className="text-xs text-muted-foreground">
            {questions.length} questions · {saved} answered before
          </span>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          One idiom has been taken out of each sentence. The other three options are real idioms from
          the same neighbourhood, so the sentence has to do the deciding. Choosing right means the
          idiom is recognised; it does not mean it can be used, and this drill will not claim it.
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Answering shows the gloss, the full sentence and the story behind the image. A wrong pick and
          a right one both teach you the pair — that is why nothing stays hidden.
        </p>
      </article>

      <ol className="mt-4 space-y-3">
        {questions.map((question, position) => {
          const chosen = answers[question.id];
          const locked = chosen !== undefined;
          const right = chosen === question.answerIndex;
          return (
            <li
              key={question.id}
              className={cn(
                "rounded-panel border bg-card p-3 sm:p-4",
                locked && right
                  ? "border-success/50 bg-success/40"
                  : locked
                    ? "border-destructive/40"
                    : "border-border",
              )}
            >
              <p lang="zh-Hans" className="text-base leading-relaxed">
                <span className="text-xs text-muted-foreground">{position + 1}. </span>
                {question.prompt}
              </p>
              <div className="mt-2 grid grid-cols-2 gap-1 sm:grid-cols-4">
                {question.options.map((option, optionIndex) => (
                  <button
                    key={option}
                    type="button"
                    lang="zh-Hans"
                    disabled={locked}
                    onClick={() => answer(question, optionIndex)}
                    className={cn(
                      OPTION,
                      !locked && "border-border bg-background hover:bg-secondary",
                      locked && optionIndex === question.answerIndex
                        ? "border-success/60 bg-success/60 font-medium"
                        : null,
                      locked && optionIndex === chosen && optionIndex !== question.answerIndex
                        ? "border-destructive/60 bg-destructive/10"
                        : null,
                      locked && optionIndex !== question.answerIndex && optionIndex !== chosen
                        ? "opacity-50"
                        : null,
                    )}
                  >
                    {option}
                  </button>
                ))}
              </div>
              {locked ? (
                <div className="mt-2 border-t border-border pt-2 text-xs">
                  <p>
                    <span lang="zh-Hans" className="font-medium">
                      {question.idiom.hanzi}
                    </span>
                    {question.idiom.pinyin ? (
                      <span className="ml-2 text-muted-foreground">{question.idiom.pinyin}</span>
                    ) : null}
                    <span className="ml-2">{question.idiom.gloss}</span>
                  </p>
                  <p lang="zh-Hans" className="mt-1 text-muted-foreground">
                    {question.idiom.sentence}
                  </p>
                  <p className="mt-1 leading-relaxed text-muted-foreground">
                    <span className="font-medium text-foreground">Where it comes from: </span>
                    {question.idiom.story}
                  </p>
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {answered} of {questions.length} answered
        </p>
        <button
          type="button"
          className={PRIMARY}
          disabled={answered < questions.length || submitted}
          onClick={submit}
        >
          {submitted ? "Checked" : "Check the bank"}
        </button>
      </div>

      {submitted ? (
        <article aria-labelledby="idiom-result" className="mt-4 rounded-panel border border-border bg-card p-4 sm:p-6">
          <h2 id="idiom-result" ref={resultRef} tabIndex={-1} className="text-lg font-semibold outline-none">
            {verdict === "fail" ? "Below chance — the idioms are not there yet" : "Nothing recorded"}
          </h2>
          <p className="mt-1 text-sm">
            {correct} of {questions.length} idioms placed correctly.
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            {verdict === "fail"
              ? `At or below ${IDIOM_FAIL} of ${IDIOM_ITEMS} on a four-way choice, guessing would have done as well. This tells you the idioms aren't recognised yet — it is information, not a step backwards.`
              : `Above the ${IDIOM_FAIL}-of-${IDIOM_ITEMS} bottom mark, so this doesn't settle either way. Recognising an idiom is not the same as using it: the goal stays open until the idioms turn up in your own speech or writing, which this drill cannot check.`}
          </p>
          <button type="button" className={cn(PRIMARY, "mt-3")} onClick={restart}>
            Try again
          </button>
        </article>
      ) : null}
    </section>
  );
}
