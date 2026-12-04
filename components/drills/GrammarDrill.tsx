"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { FeedbackFlag } from "@/components/feedback/FeedbackFlag";
import type { ClozeExercise, Exercise, OrderExercise, TranslateExercise } from "@/lib/drills/grammar";
import { recordPracticeAttempt } from "@/lib/drills/local-log";
import { cn } from "@/lib/utils";

export interface GrammarDrillProps {
  exercises: Exercise[];
}

interface Attempt {
  exerciseId: string;
  grammarId: string;
  grammarTitle: string;
  correct: boolean;
}

interface QuestionResult {
  correct: boolean;
  empty: boolean;
}

interface SummaryRow {
  grammarId: string;
  grammarTitle: string;
  correct: number;
  total: number;
}

const KIND_LABEL: Record<Exercise["kind"], string> = {
  cloze: "Cloze",
  order: "Word order",
  translate: "Translate",
};

const INSTRUCTION: Record<Exercise["kind"], string> = {
  cloze: "Choose the missing word or phrase.",
  order:
    "Put the pieces back into the sentence. Choose a piece to add it; choose it in your answer to remove it.",
  translate: "Write the Chinese sentence. Punctuation and spacing are not graded.",
};

/**
 * The drill data is server-side (it is read from the generated pack), so this
 * component deliberately receives pre-built exercises and only imports types.
 * Comparison mirrors `gradeExercise` in `lib/drills/grammar.ts`: characters are
 * exact, whitespace and punctuation are not.
 */
function normalize(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]/gu, "");
}

const OPTION_BASE =
  "flex w-full items-start justify-between gap-2 rounded-chip border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-default";

const PRIMARY_BUTTON =
  "inline-flex items-center justify-center rounded-chip bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50";

export function GrammarDrill({ exercises }: GrammarDrillProps) {
  const total = exercises.length;

  const [index, setIndex] = useState(0);
  const [choice, setChoice] = useState<string | null>(null);
  const [orderPicks, setOrderPicks] = useState<number[]>([]);
  const [draft, setDraft] = useState("");
  const [result, setResult] = useState<QuestionResult | null>(null);
  const [attempts, setAttempts] = useState<Attempt[]>([]);

  const finished = index >= total;
  const exercise = finished ? undefined : exercises[index];

  const nextRef = useRef<HTMLButtonElement>(null);
  const headingRef = useRef<HTMLParagraphElement>(null);
  const summaryRef = useRef<HTMLHeadingElement>(null);
  const advanced = useRef(false);

  const answered = attempts.length;
  const correctCount = attempts.filter((attempt) => attempt.correct).length;

  const summary = useMemo(() => {
    const byPoint = new Map<string, SummaryRow>();
    for (const attempt of attempts) {
      const existing = byPoint.get(attempt.grammarId);
      if (existing) {
        existing.total += 1;
        if (attempt.correct) existing.correct += 1;
      } else {
        byPoint.set(attempt.grammarId, {
          grammarId: attempt.grammarId,
          grammarTitle: attempt.grammarTitle,
          correct: attempt.correct ? 1 : 0,
          total: 1,
        });
      }
    }
    return [...byPoint.values()].sort((a, b) => {
      if (a.grammarId === b.grammarId) return 0;
      return a.grammarId < b.grammarId ? -1 : 1;
    });
  }, [attempts]);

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
    setOrderPicks([]);
    setDraft("");
    setResult(null);
  }, []);

  const grade = useCallback(
    (response: string) => {
      if (!exercise || result) return;
      const given = normalize(response);
      const correct = given.length > 0 && given === normalize(exercise.answer);
      setResult({ correct, empty: given.length === 0 });
      recordPracticeAttempt({
        at: new Date().toISOString(),
        kind: "grammar",
        band: exercise.band,
        correct,
        // Which structure was tested, and which item. Milestone evidence needs
        // both: a point with no misses is not a weakness, and the same cloze
        // answered five times is not five items.
        point: exercise.grammarId,
        exerciseId: exercise.id,
        mode: exercise.kind,
      });
      setAttempts((previous) => [
        ...previous,
        {
          exerciseId: exercise.id,
          grammarId: exercise.grammarId,
          grammarTitle: exercise.grammarTitle,
          correct,
        },
      ]);
    },
    [exercise, result],
  );

  const chooseOption = (option: string) => {
    if (!exercise || result) return;
    setChoice(option);
    grade(option);
  };

  const addFragment = (fragmentIndex: number) => {
    if (!exercise || exercise.kind !== "order" || result) return;
    if (orderPicks.includes(fragmentIndex)) return;
    const next = [...orderPicks, fragmentIndex];
    setOrderPicks(next);
    if (next.length === exercise.fragments.length) {
      grade(next.map((picked) => exercise.fragments[picked]).join(""));
    }
  };

  const removeFragment = (fragmentIndex: number) => {
    if (result) return;
    setOrderPicks((previous) => previous.filter((picked) => picked !== fragmentIndex));
  };

  const handleTranslate = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft.trim()) return;
    grade(draft);
  };

  const handleNext = () => {
    advanced.current = true;
    resetInputs();
    setIndex((current) => current + 1);
  };

  const handleRestart = () => {
    advanced.current = true;
    resetInputs();
    setAttempts([]);
    setIndex(0);
  };

  if (total === 0) {
    return (
      <section className="rounded-panel border border-dashed border-border p-6 text-sm text-muted-foreground">
        No exercises were generated for this band.
      </section>
    );
  }

  return (
    <section aria-label="Grammar drill" className="w-full">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-medium">
          {finished ? "Set complete" : `Question ${index + 1} of ${total}`}
        </p>
        <p className="text-sm text-muted-foreground">
          {correctCount} correct of {answered} answered
        </p>
      </div>
      <div
        role="progressbar"
        aria-label="Questions answered"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={answered}
        className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted"
      >
        <div
          className="h-2 rounded-full bg-primary transition-[width]"
          style={{ width: `${(answered / total) * 100}%` }}
        />
      </div>

      {finished ? (
        <section
          aria-labelledby="grammar-drill-summary"
          className="mt-4 rounded-panel border border-border bg-card p-4 sm:p-6"
        >
          <h3
            id="grammar-drill-summary"
            ref={summaryRef}
            tabIndex={-1}
            className="text-xl font-semibold outline-none"
          >
            Set complete
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {correctCount} of {total} correct ({Math.round((correctCount / total) * 100)}%).
          </p>

          <ul className="mt-4 divide-y divide-border">
            {summary.map((point) => (
              <li key={point.grammarId} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="break-words text-sm font-medium">{point.grammarTitle}</p>
                  <p className="text-xs text-muted-foreground">{point.grammarId}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-sm tabular-nums">
                    {point.correct}/{point.total}
                  </span>
                  {point.correct < point.total ? (
                    <span className="rounded-chip bg-secondary px-1.5 py-0.5 text-[11px] font-medium text-secondary-foreground">
                      needs review
                    </span>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>

          <div className="mt-5">
            <button type="button" onClick={handleRestart} className={PRIMARY_BUTTON}>
              Start over
            </button>
          </div>
        </section>
      ) : exercise ? (
        <article
          key={exercise.id}
          aria-labelledby={`${exercise.id}-instruction`}
          className="mt-4 rounded-panel border border-border bg-card p-4 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-primary">
              {KIND_LABEL[exercise.kind]}
            </span>
            <span className="min-w-0 break-words text-xs text-muted-foreground">
              {exercise.grammarId} · {exercise.grammarTitle}
            </span>
          </div>

          <p
            id={`${exercise.id}-instruction`}
            ref={headingRef}
            tabIndex={-1}
            className="mt-3 text-sm text-muted-foreground outline-none"
          >
            {exercise.kind === "order" && exercise.granularity === "word"
              ? `${INSTRUCTION.order} Here a piece is one word.`
              : INSTRUCTION[exercise.kind]}
          </p>
          {exercise.kind === "order" && !result ? (
            <p className="mt-2 text-sm text-muted-foreground">
              The English gloss is hidden until you answer, so the ordering clue has to
              come from the Chinese.
            </p>
          ) : (
            <p className="mt-2 break-words text-base font-medium leading-relaxed">
              {exercise.prompt}
            </p>
          )}
          <FeedbackFlag
            className="mt-1"
            surface="drill"
            surfaceDetail={`grammar · ${exercise.kind}`}
            unitId={exercise.unitId ?? null}
            exerciseId={exercise.id}
            prompt={
              exercise.kind === "order"
                ? `${exercise.prompt}\n${exercise.fragments.join(" / ")}`
                : exercise.prompt
            }
            answer={
              exercise.kind === "order"
                ? orderPicks.map((picked) => exercise.fragments[picked]).join("")
                : (choice ?? draft)
            }
            expected={exercise.answer}
            label="Flag this question"
          />

          {exercise.kind === "cloze" ? (
            <ClozeQuestion
              exercise={exercise}
              choice={choice}
              answered={Boolean(result)}
              onChoose={chooseOption}
            />
          ) : null}

          {exercise.kind === "order" ? (
            <OrderQuestion
              exercise={exercise}
              picks={orderPicks}
              answered={Boolean(result)}
              onAdd={addFragment}
              onRemove={removeFragment}
            />
          ) : null}

          {exercise.kind === "translate" ? (
            <TranslateQuestion
              exercise={exercise}
              draft={draft}
              answered={Boolean(result)}
              onChange={setDraft}
              onSubmit={handleTranslate}
            />
          ) : null}

          <div aria-live="polite" aria-atomic="true" role="status">
            {result ? (
              <div
                className={cn(
                  "mt-4 rounded-chip border p-3",
                  result.correct
                    ? "border-success/40 bg-success/10 text-success"
                    : "border-destructive/40 bg-destructive/5 text-foreground",
                )}
              >
                <p className="text-sm font-semibold">
                  {result.correct ? "Correct" : result.empty ? "No answer" : "Not quite"}
                </p>
                {!result.correct ? (
                  <p className="mt-1 break-words text-sm">
                    Expected:{" "}
                    <span lang="zh-Hans" className="text-base font-medium">
                      {exercise.answer}
                    </span>
                  </p>
                ) : null}
                <p className="mt-1 break-words text-sm">
                  {exercise.source === "dialogue" ? "Full line: " : "Official sentence: "}
                  <span lang="zh-Hans" className="text-base">
                    {exercise.exampleZh}
                  </span>
                </p>
                <p className="mt-2 text-sm">
                  <span className="font-medium">{exercise.grammarTitle}</span>{" "}
                  <span className="text-muted-foreground">({exercise.grammarId})</span>
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {exercise.explanation
                    ? `"${exercise.explanation}"`
                    : "No explanation is recorded for this point yet."}
                  {exercise.explanationSource === "auto-drafted" ? (
                    <span className="ml-1 font-medium text-warning">
                      Auto-drafted explanation, needs review.
                    </span>
                  ) : null}
                </p>
                {exercise.trap ? (
                  <p className="mt-2 rounded-chip border border-warning/40 bg-warning/5 p-2 text-sm leading-relaxed">
                    <span className="font-medium">The usual mistake: </span>
                    {exercise.trap}
                  </p>
                ) : null}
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

function ClozeQuestion({
  exercise,
  choice,
  answered,
  onChoose,
}: {
  exercise: ClozeExercise;
  choice: string | null;
  answered: boolean;
  onChoose: (option: string) => void;
}) {
  return (
    <div className="mt-4">
      <p
        lang="zh-Hans"
        className="break-words rounded-chip border border-border bg-secondary/60 px-3 py-3 text-xl font-medium leading-relaxed sm:text-2xl"
      >
        {exercise.text}
      </p>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {exercise.options.map((option) => {
          const isAnswer = option === exercise.answer;
          const isChoice = option === choice;
          return (
            <button
              key={option}
              type="button"
              onClick={() => onChoose(option)}
              disabled={answered}
              className={cn(
                OPTION_BASE,
                !answered && "border-border bg-background hover:bg-secondary",
                answered && isAnswer
                  ? "border-success/60 bg-success/10 text-success"
                  : null,
                answered && isChoice && !isAnswer
                  ? "border-destructive/60 bg-destructive/10"
                  : null,
                answered && !isAnswer && !isChoice && "border-border bg-background opacity-60",
              )}
            >
              <span lang="zh-Hans" className="break-words text-lg">
                {option}
              </span>
              {answered && isAnswer ? (
                <span className="shrink-0 text-xs font-medium text-success">
                  Correct answer
                </span>
              ) : null}
              {answered && isChoice && !isAnswer ? (
                <span className="shrink-0 text-xs font-medium text-destructive">Your choice</span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function OrderQuestion({
  exercise,
  picks,
  answered,
  onAdd,
  onRemove,
}: {
  exercise: OrderExercise;
  picks: number[];
  answered: boolean;
  onAdd: (fragmentIndex: number) => void;
  onRemove: (fragmentIndex: number) => void;
}) {
  const used = new Set(picks);
  return (
    <div className="mt-4">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        Your order
      </p>
      <ol className="mt-2 flex min-h-12 flex-wrap gap-2 rounded-chip border border-dashed border-border bg-secondary/40 p-2">
        {picks.length === 0 ? (
          <li className="px-1 py-1 text-sm text-muted-foreground">No fragments chosen yet.</li>
        ) : null}
        {picks.map((fragmentIndex, position) => (
          <li key={`${fragmentIndex}-${position}`} className="min-w-0">
            <button
              type="button"
              onClick={() => onRemove(fragmentIndex)}
              disabled={answered}
              aria-label={`Remove fragment ${position + 1}: ${exercise.fragments[fragmentIndex]}`}
              className="max-w-full break-words rounded-chip border border-border bg-background px-2.5 py-1.5 text-left text-base hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-default"
            >
              <span className="mr-1 text-xs tabular-nums text-muted-foreground">
                {position + 1}.
              </span>
              <span lang="zh-Hans">{exercise.fragments[fragmentIndex]}</span>
              {!answered ? (
                <span className="ml-1 text-xs text-muted-foreground">(remove)</span>
              ) : null}
            </button>
          </li>
        ))}
      </ol>

      <p className="mt-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        Fragments
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {exercise.fragments.map((fragment, fragmentIndex) => {
          const selected = used.has(fragmentIndex);
          return (
            <button
              key={`${fragment}-${fragmentIndex}`}
              type="button"
              onClick={() => onAdd(fragmentIndex)}
              disabled={selected || answered}
              className={cn(
                "max-w-full break-words rounded-chip border border-border bg-background px-2.5 py-1.5 text-left text-base hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-default",
                selected && "opacity-40",
              )}
            >
              <span lang="zh-Hans">{fragment}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function TranslateQuestion({
  exercise,
  draft,
  answered,
  onChange,
  onSubmit,
}: {
  exercise: TranslateExercise;
  draft: string;
  answered: boolean;
  onChange: (value: string) => void;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <form onSubmit={onSubmit} className="mt-4">
      <label htmlFor={`${exercise.id}-answer`} className="text-sm font-medium">
        Your Chinese sentence
      </label>
      <textarea
        id={`${exercise.id}-answer`}
        value={draft}
        onChange={(event) => onChange(event.target.value)}
        disabled={answered}
        rows={3}
        lang="zh-Hans"
        autoComplete="off"
        spellCheck={false}
        placeholder="Type the sentence in Chinese."
        className="mt-2 w-full resize-y rounded-chip border border-input bg-background px-3 py-2 text-base leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-70"
      />
      {!answered ? (
        <div className="mt-2 flex justify-end">
          <button type="submit" disabled={!draft.trim()} className={PRIMARY_BUTTON}>
            Check answer
          </button>
        </div>
      ) : null}
    </form>
  );
}
