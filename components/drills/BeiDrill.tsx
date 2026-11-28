"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { BeiItem } from "@/lib/drills/bei";
import {
  BEI_FAILURE_LABELS,
  BEI_POINT,
  gradeBeiAnswer,
  type BeiFailureMode,
  type BeiGrade,
} from "@/lib/drills/bei-grade";
import {
  readPracticeLog,
  recordPracticeAttempt,
  type PracticeAttempt,
} from "@/lib/drills/local-log";
import { cn } from "@/lib/utils";

export interface BeiDrillProps {
  items: BeiItem[];
}

interface SessionAnswer {
  id: string;
  construction: "ba" | "bei";
  correct: boolean;
  failure: BeiFailureMode | null;
}

const OPTION_BASE =
  "flex w-full items-start justify-between gap-2 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-default";

const PRIMARY_BUTTON =
  "inline-flex items-center justify-center rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50";

function constructionLabel(construction: "ba" | "bei"): string {
  return construction === "ba" ? "把 construction" : "被 construction";
}

/**
 * Distinct items transformed in this browser.
 *
 * The log is the evidence, so this reads it back instead of counting session
 * state. Repeats collapse: answering one item five times is one transformed
 * sentence, which is what the milestone's "15 sentences" should mean. The id
 * filter also keeps an unrelated grammar drill's `bei.transform`-looking ids
 * (there are none, but ids are a shared namespace) out of this denominator.
 */
function countSaved(log: readonly PracticeAttempt[], ids: ReadonlySet<string>): number {
  const seen = new Set<string>();
  for (const attempt of log) {
    if (attempt.kind !== "grammar" || attempt.point !== BEI_POINT) continue;
    if (attempt.exerciseId && ids.has(attempt.exerciseId)) seen.add(attempt.exerciseId);
  }
  return seen.size;
}

/**
 * 把/被 transformation drill.
 *
 * One prompt, four renderings, one grammatical. The component never imports
 * the bank itself: it receives the seeded items from the server page and only
 * imports types, so grading and the log stay client-side without dragging the
 * item data through the bundle.
 *
 * It does not measure production: a learner can eliminate three options and
 * still be unable to write the fourth. It also cannot check the explanation
 * half in the learner's own words; it only shows the item's one-line reason
 * after the choice is made.
 */
export function BeiDrill({ items }: BeiDrillProps) {
  const total = items.length;

  const [index, setIndex] = useState(0);
  const [choice, setChoice] = useState<number | null>(null);
  const [result, setResult] = useState<BeiGrade | null>(null);
  const [session, setSession] = useState<SessionAnswer[]>([]);
  const [saved, setSaved] = useState(0);

  const itemIds = useMemo(() => new Set(items.map((item) => item.id)), [items]);

  useEffect(() => {
    setSaved(countSaved(readPracticeLog(), itemIds));
  }, [itemIds]);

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

      const graded = gradeBeiAnswer(item, optionIndex);
      setChoice(optionIndex);
      setResult(graded);

      recordPracticeAttempt({
        at: new Date().toISOString(),
        kind: "grammar",
        band: item.band,
        correct: graded.correct,
        // The milestone is grammar.bei; evidence for it is keyed to this point
        // and this item, not to a domain-wide grammar percentage.
        point: BEI_POINT,
        exerciseId: item.id,
      });

      // Read the log back rather than inferring progress from this session: a
      // blocked or full storage quota must not inflate the count.
      setSaved(countSaved(readPracticeLog(), itemIds));
      setSession((previous) => [
        ...previous,
        {
          id: item.id,
          construction: item.construction,
          correct: graded.correct,
          failure: graded.failure,
        },
      ]);
    },
    [item, result, itemIds],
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
    <section aria-label="把 and 被 transformation drill" className="w-full">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-medium">
          {finished ? "Set complete" : `Question ${index + 1} of ${total}`}
        </p>
        <p className="text-sm text-muted-foreground">
          {saved} of {total} transformed
        </p>
      </div>
      <div
        role="progressbar"
        aria-label="Distinct items transformed and saved in this browser"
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
        Saved progress counts distinct items in this browser&apos;s practice log
        (kind grammar, point {BEI_POINT}); retrying an item does not raise it.
      </p>

      {finished ? (
        <section
          aria-labelledby="bei-drill-summary"
          className="mt-4 rounded-xl border border-border bg-card p-4 sm:p-6"
        >
          <h3
            id="bei-drill-summary"
            ref={summaryRef}
            tabIndex={-1}
            className="text-xl font-semibold outline-none"
          >
            Set complete
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {correctCount} of {answered} correct in this session ({Math.round((correctCount / Math.max(1, answered)) * 100)}%).
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {saved} of {total} distinct items transformed across sessions in this browser.
          </p>

          <ul className="mt-4 divide-y divide-border">
            {session.map((entry, position) => (
              <li key={`${entry.id}-${position}`} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{entry.id}</p>
                  <p className="text-xs text-muted-foreground">
                    {constructionLabel(entry.construction)}
                    {entry.failure ? ` · ${BEI_FAILURE_LABELS[entry.failure]}` : null}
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
              Transform into {item.construction === "ba" ? "把" : "被"}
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
            Choose the one grammatical 把 or 被 rendering. Three of the four are
            the failure modes this construction invites.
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
                    result && isChoice && !isAnswer
                      ? "border-destructive/60 bg-destructive/10"
                      : null,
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
                        {BEI_FAILURE_LABELS[option.failure]}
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
                    Failure mode: {BEI_FAILURE_LABELS[result.failure]}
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
                <p className="mt-2 text-xs text-muted-foreground">
                  {item.source === "corpus" && item.sourcePointId
                    ? `Official HSK example (${item.sourcePointId}${
                        item.sourceExampleIndex === null ? "" : `, sentence ${item.sourceExampleIndex + 1}`
                      }).`
                    : "Authored item for this drill, not an official sentence."}
                </p>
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
