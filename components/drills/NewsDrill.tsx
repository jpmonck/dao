"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { NewsItem } from "@/lib/reading/news";
import {
  NEWS_CHAR_PASS,
  NEWS_POINT,
  NEWS_WORD_PASS,
  newsVerdict,
} from "@/lib/reading/news-shared";
import { readPracticeLog, recordPracticeAttempt } from "@/lib/drills/local-log";
import { cn } from "@/lib/utils";

/**
 * Read an unseen news item, then answer twenty character and ten compound
 * questions drawn from it.
 *
 * The text stays on screen only while it is being read. It is hidden for the
 * questions on purpose: leaving it up would turn "what does 暂时 mean" into a
 * lookup, and the point of the sample is that the reader has already processed
 * the text. Nothing is timed — the milestone names 95% recognition, not a speed.
 *
 * What this cannot measure: 95% of characters *in the text* is estimated from
 * twenty of them, and a gloss question tests the sense the author picked, not the
 * whole word. Both are stated in the result, not just in a docstring.
 */

export interface NewsDrillProps {
  item: NewsItem;
}

type Phase = "read" | "chars" | "words" | "done";

const OPTION =
  "flex w-full items-center justify-between gap-3 rounded-chip border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-default";
const PRIMARY =
  "inline-flex items-center justify-center rounded-chip bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

function countAnswers(log: ReturnType<typeof readPracticeLog>, prefix: string): number {
  const seen = new Set<string>();
  for (const attempt of log) {
    if (attempt.kind !== "reading" || attempt.point !== NEWS_POINT) continue;
    if (attempt.exerciseId?.startsWith(prefix)) seen.add(attempt.exerciseId);
  }
  return seen.size;
}

export function NewsDrill({ item }: NewsDrillProps) {
  const [phase, setPhase] = useState<Phase>("read");
  const [charIndex, setCharIndex] = useState(0);
  const [wordIndex, setWordIndex] = useState(0);
  const [choice, setChoice] = useState<number | null>(null);
  const [charRight, setCharRight] = useState(0);
  const [wordRight, setWordRight] = useState(0);
  const [shown, setShown] = useState<Array<{ id: string; label: string; correct: boolean }>>([]);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);

  const charPrefix = `${item.id}.c.`;
  const wordPrefix = `${item.id}.w.`;
  const answeredChars = useMemo(() => countAnswers(readPracticeLog(), charPrefix), [charPrefix]);
  const answeredWords = useMemo(() => countAnswers(readPracticeLog(), wordPrefix), [wordPrefix]);
  const priorSitting = answeredChars + answeredWords > 0;

  const char = phase === "chars" ? item.chars[charIndex] : undefined;
  const word = phase === "words" ? item.words[wordIndex] : undefined;
  const question = char ?? word;
  const id = char ? `${charPrefix}${char.id}` : word ? `${wordPrefix}${word.id}` : null;

  useEffect(() => {
    headingRef.current?.focus();
  }, [phase, charIndex, wordIndex]);

  /*
   * Answering disables every option, so the button that was pressed cannot
   * keep focus and the keyboard would fall to <body> on every question. The
   * next control is the way on.
   */
  const nextRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (choice !== null) nextRef.current?.focus({ preventScroll: true });
  }, [choice]);

  const answer = useCallback(
    (optionIndex: number) => {
      if (!question || !id || choice !== null) return;
      const correct = optionIndex === question.answerIndex;
      setChoice(optionIndex);
      if (char) setCharRight((value) => value + (correct ? 1 : 0));
      if (word) setWordRight((value) => value + (correct ? 1 : 0));
      setShown((value) => [
        ...value,
        { id, label: char ? char.char : word ? word.word : "", correct },
      ]);

      recordPracticeAttempt({
        at: new Date().toISOString(),
        kind: "reading",
        band: 5,
        correct,
        point: NEWS_POINT,
        exerciseId: id,
      });
    },
    [char, choice, id, question, word],
  );

  const next = () => {
    setChoice(null);
    if (phase === "chars") {
      if (charIndex + 1 < item.chars.length) setCharIndex(charIndex + 1);
      else {
        setPhase("words");
        setWordIndex(0);
      }
      return;
    }
    if (phase === "words") {
      if (wordIndex + 1 < item.words.length) setWordIndex(wordIndex + 1);
      else setPhase("done");
    }
  };

  const restart = () => {
    setPhase("read");
    setCharIndex(0);
    setWordIndex(0);
    setChoice(null);
    setCharRight(0);
    setWordRight(0);
    setShown([]);
  };

  const verdict = newsVerdict(charRight, wordRight);
  const charRate = Math.round((charRight / item.chars.length) * 100);
  const wordRate = Math.round((wordRight / item.words.length) * 100);

  if (phase === "read") {
    return (
      <section aria-labelledby="news-read-heading" className="w-full">
        <article className="rounded-panel border border-border bg-card p-4 sm:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="news-read-heading" tabIndex={-1} className="text-lg font-semibold outline-none">
              {item.title}
            </h2>
            <span className="text-xs text-muted-foreground">
              {item.characters} characters · {item.distinct} distinct
            </span>
          </div>
          <p
            lang="zh-Hans"
            className="mt-3 whitespace-pre-line break-words text-xl leading-loose sm:text-2xl"
          >
            {item.hanzi}
          </p>
          <p className="mt-3 text-sm text-muted-foreground">{item.summary}</p>

          {priorSitting ? (
            <p className="mt-4 rounded-chip border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
              You have answered questions on this item before. Only the first sitting is judged, and
              the answers you saw then are on this page — a second sitting is practice, not evidence.
              Use another item for a clean measurement.
            </p>
          ) : null}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              Then {item.chars.length} character questions and {item.words.length} compound
              questions. The text is hidden while you answer.
            </p>
            <button
              type="button"
              className={PRIMARY}
              onClick={() => {
                setPhase("chars");
                headingRef.current?.focus();
              }}
            >
              I&apos;ve read it
            </button>
          </div>
        </article>
      </section>
    );
  }

  if (phase === "done") {
    return (
      <section aria-labelledby="news-result-heading" className="w-full">
        <div className="rounded-panel border border-border bg-card p-4 sm:p-6">
          <h2 id="news-result-heading" tabIndex={-1} className="text-lg font-semibold outline-none">
            {verdict === "pass"
              ? "Both bars met"
              : verdict === "fail"
                ? "Well below the bars"
                : "In between — nothing recorded"}
          </h2>
          <p className="mt-2 text-sm">
            Characters{" "}
            <span className="font-medium tabular-nums">
              {charRight} of {item.chars.length} ({charRate}%)
            </span>
            , against a 95% bar. Compounds{" "}
            <span className="font-medium tabular-nums">
              {wordRight} of {item.words.length} ({wordRate}%)
            </span>
            , against an 80% bar.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            {verdict === "pass"
              ? "That meets the bar: 95% of characters in an unseen 150-character news item read, and 80% of its compounds glossed. It is an estimate from twenty characters and ten words, not a count of every character in the text."
              : verdict === "fail"
                ? "This is below the mark: fewer than 70% of characters or 50% of compounds means the text wasn't read this time, whatever else may be true. The pass mark wasn't reached either."
                : `Meeting this needs ${Math.ceil(NEWS_CHAR_PASS * item.chars.length)} of ${item.chars.length} characters and ${Math.ceil(NEWS_WORD_PASS * item.words.length)} of ${item.words.length} compounds. Neither the pass mark nor the bottom mark was reached, so nothing is recorded — close is not the same as not being able to.`}
          </p>

          <ul className="mt-4 grid gap-1 text-xs text-muted-foreground">
            {shown.map((entry) => (
              <li key={entry.id} className="flex justify-between gap-2">
                <span lang="zh-Hans">{entry.label}</span>
                <span>{entry.correct ? "right" : "miss"}</span>
              </li>
            ))}
          </ul>

          <div className="mt-5 flex flex-wrap gap-2">
            <button type="button" onClick={restart} className={PRIMARY}>
              Read it again
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section aria-label="Unseen news comprehension" className="w-full">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-medium">
          {phase === "chars" ? "Character" : "Compound"}{" "}
          {(phase === "chars" ? charIndex : wordIndex) + 1} of{" "}
          {phase === "chars" ? item.chars.length : item.words.length}
        </p>
        <p className="text-sm text-muted-foreground">{item.title}</p>
      </div>

      <div className="mt-3 rounded-panel border border-border bg-card p-4 sm:p-6">
        <div ref={feedbackRef} aria-live="polite" aria-atomic="true" role="status">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">
            {phase === "chars" ? "How is this character pronounced in the text?" : "What does this word mean here?"}
          </p>
          <p
            lang="zh-Hans"
            className={cn(
              "mt-3 text-center font-medium",
              phase === "chars" ? "text-6xl leading-none" : "text-4xl leading-normal",
            )}
          >
            {phase === "chars" ? char?.char : word?.word}
          </p>
          {choice !== null && question ? (
            <p className="mt-3 text-center text-sm text-muted-foreground">
              {question.options[question.answerIndex]}
              {choice === question.answerIndex ? " — correct" : " — was the answer"}
            </p>
          ) : (
            <p className="mt-3 text-center text-sm text-muted-foreground">
              {phase === "chars"
                ? "Four readings. One is right in this sentence."
                : "Four senses. One is the sense this text uses."}
            </p>
          )}
        </div>

        <div className="mt-5 grid gap-2 sm:grid-cols-2">
          {question?.options.map((option, optionIndex) => {
            const isAnswer = optionIndex === question.answerIndex;
            const isChoice = optionIndex === choice;
            return (
              <button
                key={`${option}-${optionIndex}`}
                type="button"
                onClick={() => answer(optionIndex)}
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
                <span lang={phase === "chars" ? undefined : "en"}>{option}</span>
                {choice !== null && isChoice ? (
                  <span className="shrink-0 text-xs font-medium">
                    {isAnswer ? "right" : "your choice"}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        {choice !== null ? (
          <div className="mt-5 flex justify-end">
            <button type="button" ref={nextRef} onClick={next} className={PRIMARY}>
              {phase === "chars" && charIndex + 1 >= item.chars.length
                ? `Next: ${item.words.length} compounds`
                : phase === "words" && wordIndex + 1 >= item.words.length
                  ? "See result"
                  : "Next"}
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
