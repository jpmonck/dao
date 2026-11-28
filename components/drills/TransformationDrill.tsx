"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { COMPLEMENT_FAILURE_LABELS, gradeComplementAnswer } from "@/lib/drills/complements-grade";
import { BEI_FAILURE_LABELS, gradeBeiAnswer } from "@/lib/drills/bei-grade";
import {
  readPracticeLog,
  recordPracticeAttempt,
  type PracticeAttempt,
} from "@/lib/drills/local-log";
import { cn } from "@/lib/utils";

/**
 * One prompt, four rewrites, one grammatical.
 *
 * Both transformation drills — 把/被 and the complements — are the same
 * exercise with different sentences and different failure taxonomies, so they
 * share this shell rather than two copies that drift. The component never
 * imports a bank: the seeded items arrive from the server page and only the
 * grader and the labels are client-side, so the item data stays out of the
 * bundle.
 *
 * What it does not measure, for either drill: production. A learner can
 * eliminate three options and still be unable to write the fourth, or explain
 * in their own words when a construction is preferred. The one-line reason is
 * shown, not elicited, and the evidence rule for both milestones is fail-only
 * for exactly that reason.
 */

export interface TransformationOptionView {
  zh: string;
  /** null marks the grammatical rendering. */
  failure: string | null;
  reason: string;
}

export interface TransformationItemView {
  id: string;
  band: number;
  base: string;
  gloss: string;
  answer: string;
  answerIndex: number;
  options: readonly TransformationOptionView[];
  /** Short label for the completion list, e.g. "result complement". */
  tag: string;
  /** The badge above the prompt, e.g. "Result complement". */
  eyebrow: string;
  /** Provenance line shown after answering. */
  provenance: string;
}

export type TransformationVariant = "bei" | "complements";

export interface TransformationDrillProps {
  variant: TransformationVariant;
  items: TransformationItemView[];
  /** Practice-log point id, e.g. `bei.transform`. */
  point: string;
  /** What the drill asks the learner to do, in one sentence. */
  instruction: string;
  /** Accessible name for the section. */
  ariaLabel: string;
  /** Shown as "{saved} of {total} {doneNoun}". */
  doneNoun: string;
}

interface SessionAnswer {
  id: string;
  tag: string;
  correct: boolean;
  failure: string | null;
}

interface Graded {
  correct: boolean;
  verdict: "correct" | "wrong" | "empty";
  failure: string | null;
  feedback: string;
}

const OPTION_BASE =
  "flex w-full items-start justify-between gap-2 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-default";

const PRIMARY_BUTTON =
  "inline-flex items-center justify-center rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50";

/**
 * Grade one choice through the drill's own grader.
 *
 * The two graders type their failure modes as their own unions, and this shell
 * holds them as strings so one component can serve both. The cast is the seam:
 * the banks are ours, a test asserts every distractor carries exactly one label
 * from its drill's union, and an unknown label would render as the raw string
 * rather than break the page.
 */
function grade(variant: TransformationVariant, item: TransformationItemView, chosen: number): Graded {
  const options = item.options as unknown as Array<{ zh: string; failure: never; reason: string }>;
  if (variant === "bei") {
    const result = gradeBeiAnswer(
      {
        id: item.id,
        base: item.base,
        gloss: item.gloss,
        answer: item.answer,
        answerIndex: item.answerIndex,
        why: "",
        options,
      },
      chosen,
    );
    return {
      correct: result.correct,
      verdict: result.verdict,
      failure: result.failure,
      feedback: result.feedback,
    };
  }
  const result = gradeComplementAnswer(
    {
      id: item.id,
      kind: "result",
      base: item.base,
      gloss: item.gloss,
      answer: item.answer,
      answerIndex: item.answerIndex,
      complement: "",
      options,
    },
    chosen,
  );
  return {
    correct: result.correct,
    verdict: result.verdict,
    failure: result.failure,
    feedback: result.feedback,
  };
}

function labelsFor(variant: TransformationVariant): Record<string, string> {
  return variant === "bei"
    ? (BEI_FAILURE_LABELS as Record<string, string>)
    : (COMPLEMENT_FAILURE_LABELS as Record<string, string>);
}

/**
 * Distinct items answered in this browser.
 *
 * The log is the evidence, so this reads it back rather than counting session
 * state: a blocked or full storage quota must not inflate progress. Repeats
 * collapse, because answering one item five times is one sentence transformed,
 * which is what the milestone's "15 sentences" has to mean.
 */
function countSaved(
  log: readonly PracticeAttempt[],
  point: string,
  ids: ReadonlySet<string>,
): number {
  const seen = new Set<string>();
  for (const attempt of log) {
    if (attempt.kind !== "grammar" || attempt.point !== point) continue;
    if (attempt.exerciseId && ids.has(attempt.exerciseId)) seen.add(attempt.exerciseId);
  }
  return seen.size;
}

export function TransformationDrill({
  variant,
  items,
  point,
  instruction,
  ariaLabel,
  doneNoun,
}: TransformationDrillProps) {
  const total = items.length;
  const labels = useMemo(() => labelsFor(variant), [variant]);

  const [index, setIndex] = useState(0);
  const [choice, setChoice] = useState<number | null>(null);
  const [result, setResult] = useState<Graded | null>(null);
  const [session, setSession] = useState<SessionAnswer[]>([]);
  const [saved, setSaved] = useState(0);

  const itemIds = useMemo(() => new Set(items.map((item) => item.id)), [items]);

  useEffect(() => {
    setSaved(countSaved(readPracticeLog(), point, itemIds));
  }, [itemIds, point]);

  const finished = index >= total;
  const item = finished ? undefined : items[index];

  const nextRef = useRef<HTMLButtonElement>(null);
  const headingRef = useRef<HTMLParagraphElement>(null);
  const summaryRef = useRef<HTMLHeadingElement>(null);
  const advanced = useRef(false);

  const answered = session.length;
  const correctCount = session.filter((entry) => entry.correct).length;

  useEffect(() => {
    if (result) nextRef.current?.focus();
  }, [result]);

  useEffect(() => {
    if (!advanced.current) return;
    if (index < total) headingRef.current?.focus();
    else summaryRef.current?.focus();
  }, [index, total]);

  const resetInputs = useCallback(() => {
    setChoice(null);
    setResult(null);
  }, []);

  const choose = useCallback(
    (optionIndex: number) => {
      if (!item || result) return;

      const graded = grade(variant, item, optionIndex);
      setChoice(optionIndex);
      setResult(graded);

      recordPracticeAttempt({
        at: new Date().toISOString(),
        kind: "grammar",
        // The banks type band as HskBand; this shell keeps it numeric so it can
        // serve a drill with no syllabus band at all.
        band: item.band,
        correct: graded.correct,
        // The milestone is read from this point and this item, not from a
        // domain-wide grammar percentage.
        point,
        exerciseId: item.id,
      });

      setSaved(countSaved(readPracticeLog(), point, itemIds));
      setSession((previous) => [
        ...previous,
        { id: item.id, tag: item.tag, correct: graded.correct, failure: graded.failure },
      ]);
    },
    [item, itemIds, point, result, variant],
  );

  const handleNext = () => {
    advanced.current = true;
    resetInputs();
    setIndex((current) => current + 1);
  };

  const handleRestart = () => {
    advanced.current = true;
    resetInputs();
    setSession([]);
    setIndex(0);
  };

  if (total === 0) {
    return (
      <section className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">
        No items were built for this drill.
      </section>
    );
  }

  return (
    <section aria-label={ariaLabel} className="w-full">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-medium">
          {finished ? "Set complete" : `Question ${index + 1} of ${total}`}
        </p>
        <p className="text-sm text-muted-foreground">
          {saved} of {total} {doneNoun}
        </p>
      </div>
      <div
        role="progressbar"
        aria-label={`Distinct items ${doneNoun}, saved in this browser`}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={saved}
        className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted"
      >
        <div
          className="h-2 rounded-full bg-primary transition-[width]"
          style={{ width: `${(saved / total) * 100}%` }}
        />
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Saved progress counts distinct items in this browser&apos;s practice log (kind grammar,
        point {point}); retrying an item does not raise it.
      </p>

      {finished ? (
        <section
          aria-labelledby="transformation-summary"
          className="mt-4 rounded-xl border border-border bg-card p-4 sm:p-6"
        >
          <h3
            id="transformation-summary"
            ref={summaryRef}
            tabIndex={-1}
            className="text-xl font-semibold outline-none"
          >
            Set complete
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {correctCount} of {answered} correct in this session (
            {Math.round((correctCount / Math.max(1, answered)) * 100)}%).
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {saved} of {total} distinct items {doneNoun} across sessions in this browser.
          </p>

          <ul className="mt-4 divide-y divide-border">
            {session.map((entry, position) => (
              <li
                key={`${entry.id}-${position}`}
                className="flex items-center justify-between gap-3 py-2"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium">{entry.id}</p>
                  <p className="text-xs text-muted-foreground">
                    {entry.tag}
                    {entry.failure ? ` · ${labels[entry.failure] ?? entry.failure}` : null}
                  </p>
                </div>
                <span className="shrink-0 text-sm tabular-nums">
                  {entry.correct ? "right" : "miss"}
                </span>
              </li>
            ))}
          </ul>

          <div className="mt-5">
            <button type="button" onClick={handleRestart} className={PRIMARY_BUTTON}>
              Start over
            </button>
          </div>
        </section>
      ) : item ? (
        <article
          key={item.id}
          aria-labelledby={`${item.id}-instruction`}
          className="mt-4 rounded-xl border border-border bg-card p-4 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-primary">
              {item.eyebrow}
            </span>
            <span className="min-w-0 break-words text-xs text-muted-foreground">
              {item.id} · HSK {item.band}
            </span>
          </div>

          <p
            id={`${item.id}-instruction`}
            ref={headingRef}
            tabIndex={-1}
            className="mt-3 text-sm text-muted-foreground outline-none"
          >
            {instruction}
          </p>

          <p
            lang="zh-Hans"
            className="mt-3 break-words rounded-lg border border-border bg-secondary/60 px-3 py-3 text-xl font-medium leading-relaxed sm:text-2xl"
          >
            {item.base}
          </p>
          <p className="mt-2 break-words text-sm text-muted-foreground">{item.gloss}</p>

          <div className="mt-4 grid gap-2">
            {item.options.map((option, optionIndex) => {
              const isAnswer = optionIndex === item.answerIndex;
              const isChoice = optionIndex === choice;
              return (
                <button
                  key={`${option.zh}-${optionIndex}`}
                  type="button"
                  onClick={() => choose(optionIndex)}
                  disabled={Boolean(result)}
                  className={cn(
                    OPTION_BASE,
                    !result && "border-border bg-background hover:bg-secondary",
                    result && isAnswer
                      ? "border-emerald-600/60 bg-emerald-50 text-emerald-950 dark:border-emerald-500/60 dark:bg-emerald-950/40 dark:text-emerald-100"
                      : null,
                    result && isChoice && !isAnswer ? "border-destructive/60 bg-destructive/10" : null,
                    result && !isAnswer && !isChoice && "border-border bg-background opacity-60",
                  )}
                >
                  <span lang="zh-Hans" className="break-words text-lg">
                    {option.zh}
                  </span>
                  <span className="shrink-0 text-right text-xs">
                    {result && isAnswer ? (
                      <span className="font-medium text-emerald-700 dark:text-emerald-300">
                        Grammatical
                      </span>
                    ) : null}
                    {result && isChoice && !isAnswer ? (
                      <span className="font-medium text-destructive">Your choice</span>
                    ) : null}
                    {result && !isAnswer && option.failure ? (
                      <span
                        className={cn(
                          "block text-muted-foreground",
                          isChoice && "mt-0.5 text-destructive",
                        )}
                      >
                        {labels[option.failure] ?? option.failure}
                      </span>
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>

          <div aria-live="polite" aria-atomic="true" role="status">
            {result ? (
              <div
                className={cn(
                  "mt-4 rounded-lg border p-3",
                  result.correct
                    ? "border-emerald-600/40 bg-emerald-50 text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-950/30 dark:text-emerald-100"
                    : "border-destructive/40 bg-destructive/5 text-foreground",
                )}
              >
                <p className="text-sm font-semibold">
                  {result.correct ? "Correct" : result.verdict === "empty" ? "No answer" : "Not quite"}
                </p>
                {!result.correct && result.failure ? (
                  <p className="mt-1 text-xs font-medium">
                    Failure mode: {labels[result.failure] ?? result.failure}
                  </p>
                ) : null}
                {!result.correct ? (
                  <p className="mt-1 break-words text-sm">
                    Expected:{" "}
                    <span lang="zh-Hans" className="text-base font-medium">
                      {item.answer}
                    </span>
                  </p>
                ) : null}
                <p className="mt-2 break-words text-sm">{result.feedback}</p>
                <p className="mt-2 text-xs text-muted-foreground">{item.provenance}</p>
              </div>
            ) : null}
          </div>

          {result ? (
            <div className="mt-4 flex justify-end">
              <button ref={nextRef} type="button" onClick={handleNext} className={PRIMARY_BUTTON}>
                {index + 1 >= total ? "See summary" : "Next question"}
              </button>
            </div>
          ) : null}
        </article>
      ) : null}
    </section>
  );
}
