"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { ProseItem } from "@/lib/reading/prose";
import {
  PROSE_CHAR_PASS,
  PROSE_POINT,
  PROSE_WORD_PASS,
  proseVerdict,
} from "@/lib/reading/prose-shared";
import { readPracticeLog, recordPracticeAttempt } from "@/lib/drills/local-log";
import { cn } from "@/lib/utils";

/**
 * A page of prose, then the questions that decide whether it was read.
 *
 * Two sets, and both must be answered: 34 characters asked by pronunciation and
 * 8 compounds asked by sense. The character grid is a grid on purpose — reading
 * a page is a hundred small recognitions at speed, so answering them one modal at
 * a time would measure something calmer than reading.
 *
 * Nothing is revealed until the last question is answered. That is what makes the
 * second sitting worthless: the pinyin and glosses are on the page by then, and
 * the evidence rule takes only the first answer to each question.
 */

export interface ProseReadingDrillProps {
  item: ProseItem;
}

const OPTION =
  "rounded-md border px-2 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:cursor-default";
const PRIMARY =
  "inline-flex items-center justify-center rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-50";

export function ProseReadingDrill({ item }: ProseReadingDrillProps) {
  const [charAnswers, setCharAnswers] = useState<Record<string, number>>({});
  const [wordAnswers, setWordAnswers] = useState<Record<string, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [saved, setSaved] = useState(0);
  const resultRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const seen = new Set<string>();
    for (const attempt of readPracticeLog()) {
      if (attempt.kind !== "reading" || attempt.point !== PROSE_POINT) continue;
      if (attempt.exerciseId?.startsWith(`${item.id}.`)) seen.add(attempt.exerciseId);
    }
    setSaved(seen.size);
  }, [item.id]);

  const total = item.chars.length + item.words.length;
  const answered = Object.keys(charAnswers).length + Object.keys(wordAnswers).length;

  const answer = useCallback(
    (kind: "char" | "word", id: string, optionIndex: number, correct: boolean, band: number) => {
      const setter = kind === "char" ? setCharAnswers : setWordAnswers;
      setter((previous) => (previous[id] === undefined ? { ...previous, [id]: optionIndex } : previous));
      recordPracticeAttempt({
        at: new Date().toISOString(),
        kind: "reading",
        band,
        correct,
        point: PROSE_POINT,
        exerciseId: `${item.id}.${kind === "char" ? "c" : "w"}.${id}`,
      });
    },
    [item.id],
  );

  const charsCorrect = useMemo(
    () => item.chars.filter((question) => charAnswers[question.id] === question.answerIndex).length,
    [charAnswers, item.chars],
  );
  const wordsCorrect = useMemo(
    () => item.words.filter((question) => wordAnswers[question.id] === question.answerIndex).length,
    [item.words, wordAnswers],
  );
  const verdict = proseVerdict(charsCorrect, wordsCorrect);

  const submit = () => {
    setSubmitted(true);
    requestAnimationFrame(() => resultRef.current?.focus());
  };

  const restart = () => {
    setCharAnswers({});
    setWordAnswers({});
    setSubmitted(false);
  };

  return (
    <section aria-label="Page of literary prose" className="w-full">
      <article className="rounded-xl border border-border bg-card p-4 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="prose-title" className="text-lg font-semibold">
            {item.title}
          </h2>
          <span className="text-xs text-muted-foreground">
            {item.characters} characters · {item.distinct} distinct
          </span>
        </div>
        <p lang="zh-Hans" className="mt-3 whitespace-pre-line text-base leading-loose">
          {item.hanzi}
        </p>
        <p className="mt-3 text-xs text-muted-foreground">
          {saved} of {total} questions answered on this page before. Read it once at your own speed;
          the questions below are about the characters and words in it, not about the plot.
        </p>
      </article>

      <article aria-labelledby="prose-chars" className="mt-4 rounded-xl border border-border bg-card p-4 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="prose-chars" className="text-base font-semibold">
            1. How does each character sound?
          </h2>
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {Object.keys(charAnswers).length} of {item.chars.length}
          </p>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          Every one is taken from the passage, and every one is a character beyond the 1,800 level —
          the tail where recognition starts to fail.
        </p>

        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {item.chars.map((question) => {
            const chosen = charAnswers[question.id];
            const locked = chosen !== undefined;
            return (
              <li
                key={question.id}
                className={cn(
                  "rounded-lg border p-2",
                  locked && chosen === question.answerIndex
                    ? "border-emerald-600/50 bg-emerald-50/60 dark:bg-emerald-950/30"
                    : locked
                      ? "border-destructive/50 bg-destructive/5"
                      : "border-border",
                )}
              >
                <div className="flex items-center gap-2">
                  <span lang="zh-Hans" className="text-2xl leading-none">
                    {question.char}
                  </span>
                  <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    band {question.band}
                  </span>
                </div>
                <div className="mt-1.5 grid grid-cols-2 gap-1">
                  {question.options.map((option, optionIndex) => (
                    <button
                      key={option}
                      type="button"
                      disabled={locked}
                      onClick={() =>
                        answer("char", question.id, optionIndex, optionIndex === question.answerIndex, question.band)
                      }
                      className={cn(
                        OPTION,
                        !locked && "border-border bg-background hover:bg-secondary",
                        locked && optionIndex === question.answerIndex
                          ? "border-emerald-600/60 bg-emerald-100/60 font-medium dark:bg-emerald-900/40"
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
              </li>
            );
          })}
        </ul>
      </article>

      <article aria-labelledby="prose-words" className="mt-4 rounded-xl border border-border bg-card p-4 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="prose-words" className="text-base font-semibold">
            2. What does each word mean here?
          </h2>
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {Object.keys(wordAnswers).length} of {item.words.length}
          </p>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          The sense is the one the passage uses. Distractors are glosses of other words from this
          same page, so none of them is obviously foreign.
        </p>

        <ol className="mt-3 space-y-3">
          {item.words.map((question, position) => {
            const chosen = wordAnswers[question.id];
            const locked = chosen !== undefined;
            return (
              <li key={question.id}>
                <p className="text-sm">
                  <span className="text-muted-foreground">{position + 1}.</span>{" "}
                  <span lang="zh-Hans" className="text-base font-medium">
                    {question.word}
                  </span>
                </p>
                <div className="mt-1.5 grid gap-1 sm:grid-cols-2">
                  {question.options.map((option, optionIndex) => (
                    <button
                      key={option}
                      type="button"
                      disabled={locked}
                      onClick={() =>
                        answer("word", question.id, optionIndex, optionIndex === question.answerIndex, 4)
                      }
                      className={cn(
                        "rounded-md border px-2 py-1.5 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:cursor-default",
                        !locked && "border-border bg-background hover:bg-secondary",
                        locked && optionIndex === question.answerIndex
                          ? "border-emerald-600/60 bg-emerald-100/60 font-medium dark:bg-emerald-900/40"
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
              </li>
            );
          })}
        </ol>
      </article>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {answered} of {total} answered
        </p>
        <button type="button" className={PRIMARY} disabled={answered < total || submitted} onClick={submit}>
          {submitted ? "Checked" : "Check the page"}
        </button>
      </div>

      {submitted ? (
        <article aria-labelledby="prose-result" className="mt-4 rounded-xl border border-border bg-card p-4 sm:p-6">
          <h2 id="prose-result" ref={resultRef} tabIndex={-1} className="text-lg font-semibold outline-none">
            {verdict === "pass"
              ? "Page read — bar met"
              : verdict === "fail"
                ? "Below the bar"
                : "Between the bars — not judged"}
          </h2>
          <p className="mt-2 text-sm">
            {charsCorrect} of {item.chars.length} characters ({Math.round((charsCorrect / item.chars.length) * 100)}%
            of the tail sample) and {wordsCorrect} of {item.words.length} words.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            {verdict === "pass"
              ? `script.char-3500 asks for a page of modern prose with under 3% unknown characters. ${PROSE_CHAR_PASS} of ${item.chars.length} tail characters is about 2.3% unknown across this page, and ${PROSE_WORD_PASS} of ${item.words.length} compounds means the page was understood, not just decoded. One page is one observation, not a habit.`
              : verdict === "fail"
                ? "This is below the milestone's 3% unknown. That is a real falsification of reading at this level: the page was not read, whatever the reason. The answers are now on screen, so this passage is for study; the next sitting on it is not evidence."
                : "Neither bar was reached, so nothing is recorded. Close is not absent."}
          </p>

          <details className="mt-4">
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
      ) : null}
    </section>
  );
}
