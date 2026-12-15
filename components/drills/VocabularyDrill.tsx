"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";

import { DRILL_PRIMARY } from "@/components/drills/ScriptStanding";
import {
  VOCAB_MIN_ITEMS,
  VOCAB_PASS,
  readPracticeLog,
  recordPracticeAttempt,
  vocabEstimate,
  vocabItemsForHalfWidth,
  vocabPoint,
  type VocabEstimate,
  type VocabLevel,
} from "@/lib/drills/local-log";
import type { VocabPrompt } from "@/lib/drills/vocab";

/**
 * What each milestone actually asks for, in its own words.
 *
 * The card quotes it rather than paraphrasing, because the whole point of the
 * test is to know which half it can see: vocabulary size is a recognition
 * measurement, and four of these five milestones are not recognition claims.
 */
const LEVEL_BAR: Record<VocabLevel, string> = {
  500: "recognise 90% of them in reading",
  1500: "sustain a three-minute conversation",
  4000: "95% coverage of a graded news article",
  9000: "98% coverage of a long-form essay",
  20000: "identify each allusion's source text in a classical essay",
};

function VocabStanding({ estimate, level }: { estimate: VocabEstimate | null; level: VocabLevel }) {
  if (!estimate) {
    return (
      <p className="rounded-chip border border-border bg-card p-3 text-xs text-muted-foreground">
        Reading your saved answers…
      </p>
    );
  }

  // One string per sentence fragment: adjacent JSX text nodes render fine but
  // serialise into the accessibility tree with spaces wedged between them
  // ("( 417–500 , 95%)").
  const range = `(${Math.round(estimate.low).toLocaleString("en")}–${Math.round(
    estimate.high,
  ).toLocaleString("en")}, 95%)`;
  // The width in words, not just the interval: ±3,200 reads as a fact about
  // precision in a way "(10,137–16,530)" does not.
  const halfWidth = Math.round((estimate.halfWidth / level) * 100);
  const moreItems = vocabItemsForHalfWidth(level, estimate.rate, estimate.halfWidth / 2);
  const extraItems =
    moreItems === null ? null : Math.max(0, moreItems - estimate.items);
  const known = Math.round(estimate.known).toLocaleString("en");
  const levelText = level.toLocaleString("en");
  const rate = `${Math.round(estimate.rate * 100)}%`;
  const headline =
    estimate.items === 0
      ? `No words answered at the ${level.toLocaleString("en")} level yet`
      : `${Math.min(estimate.items, VOCAB_MIN_ITEMS)} of ${VOCAB_MIN_ITEMS} words answered at the ${level.toLocaleString("en")} level`;

  return (
    <div className="rounded-chip border border-border bg-card p-3">
      <p className="text-sm font-medium">{headline}</p>
      {estimate.judged ? (
        <>
          <p className="mt-1 text-sm">
            {`About ${known} of the first ${levelText} words recognised ${range}, after correcting for four-option guessing.`}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {`The interval is ±${Math.round(estimate.halfWidth).toLocaleString("en")} words, about ±${halfWidth}% of the level. ${extraItems === null || extraItems === 0 ? "That is as tight as this test gets at this length." : `Answering ${extraItems} more distinct ${extraItems === 1 ? "word" : "words"} at this level would halve that.`}`}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {level === 500 ? (
              <>
                <span className="font-medium text-foreground">The 500-word milestone</span> asks
                you to {LEVEL_BAR[500]}. That is what this measures, so it can be recorded:{" "}
                {estimate.rate >= VOCAB_PASS
                  ? `the 90% bar is met at ${rate}.`
                  : `the rate is ${rate}, under the 90% bar.`}{" "}
                The other half of the milestone — producing forty of them unprompted — was not
                tested.
              </>
            ) : (
              <>
                <span className="font-medium text-foreground">
                  The {level.toLocaleString("en")}-word milestone
                </span>{" "}
                asks you to {LEVEL_BAR[level]}, not to recognise a list. A recognition test cannot
                pass that, so nothing is recorded above the bar — but if the estimate cannot reach{" "}
                {level.toLocaleString("en")} words, it rules the milestone out, and the atlas says so.
              </>
            )}
          </p>
        </>
      ) : (
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          {estimate.missing > 0
            ? `${estimate.missing} more distinct ${
                estimate.missing === 1 ? "word" : "words"
              } before this says anything. Sets walk the frequency order, so a new set adds new words rather than repeats.`
            : "Every word so far came from one slice of the range, so there is nothing to scale up yet."}
        </p>
      )}
    </div>
  );
}

/**
 * Vocabulary size.
 *
 * A word in characters, four senses to choose from, and no pinyin until you
 * have answered — reading the pinyin first would turn the question into a
 * spelling test. The next set walks to words this one did not use, so the
 * estimate improves with use instead of narrowing to twenty familiar words.
 */
export function VocabularyDrill({
  items,
  level,
  seed,
}: {
  items: VocabPrompt[];
  level: VocabLevel;
  seed: number;
}) {
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [result, setResult] = useState<boolean | null>(null);
  const [seen, setSeen] = useState<boolean[]>([]);
  const [estimate, setEstimate] = useState<VocabEstimate | null>(null);

  const current = items[index] ?? null;
  const finished = index === items.length - 1 && result !== null;
  /*
   * Answering disables every option and replaces "Check" with "Next word", so
   * focus would fall to <body>. Follow the control that took its place, then
   * the first option of the next word: the keyboard never leaves the card.
   */
  const firstOptionRef = useRef<HTMLButtonElement | null>(null);
  const nextRef = useRef<HTMLButtonElement | null>(null);
  const anotherRef = useRef<HTMLAnchorElement | null>(null);
  const mounted = useRef(false);

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    if (result === null) firstOptionRef.current?.focus({ preventScroll: true });
    else if (finished) anotherRef.current?.focus({ preventScroll: true });
    else nextRef.current?.focus({ preventScroll: true });
  }, [result, index, finished]);

  const refresh = useCallback(() => {
    setEstimate(vocabEstimate(readPracticeLog(), level));
  }, [level]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const check = useCallback(() => {
    if (!current || result !== null || picked === null) return;
    const correct = picked === current.glossIndex;
    setResult(correct);
    setSeen((previous) => [...previous, correct]);
    recordPracticeAttempt({
      at: new Date().toISOString(),
      kind: "vocab",
      band: current.band,
      correct,
      point: vocabPoint(level),
      exerciseId: current.wordId,
      rank: current.rank,
    });
    refresh();
  }, [current, picked, result, level, refresh]);

  const next = useCallback(() => {
    setIndex((value) => Math.min(value + 1, items.length - 1));
    setPicked(null);
    setResult(null);
  }, [items.length]);

  if (!current) {
    return (
      <p className="rounded-chip border border-border bg-card p-4 text-sm text-muted-foreground">
        No words are available at this level yet.
      </p>
    );
  }

  const freshHref = `/drills/vocabulary?level=${level}&seed=${seed + 1}`;
  const right = seen.filter(Boolean).length;

  return (
    <div className="space-y-4">
      <VocabStanding estimate={estimate} level={level} />

      <div className="rounded-panel border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            First {level.toLocaleString("en")} words · {index + 1} of {items.length}
          </p>
          <Link
            href={freshHref}
            className="text-xs text-muted-foreground underline-offset-4 hover:underline"
          >
            New set
          </Link>
        </div>

        <div className="space-y-5 p-4">
          <div className="flex flex-col items-center gap-1">
            <p lang="zh-CN" className="text-6xl leading-tight">
              {current.hanzi}
            </p>
            {result !== null ? (
              <p className="mt-1 text-center text-sm text-muted-foreground">
                {current.pinyin} — {current.gloss}
              </p>
            ) : (
              <p className="mt-1 text-center text-xs text-muted-foreground">
                Word {current.rank.toLocaleString("en")} by frequency
              </p>
            )}
          </div>

          <fieldset>
            <legend className="text-sm font-medium">What does it mean?</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {current.glossOptions.map((option, optionIndex) => {
                const isPicked = picked === optionIndex;
                const isAnswer = optionIndex === current.glossIndex;
                const style =
                  result === null
                    ? isPicked
                      ? "border-primary bg-primary/10"
                      : "border-border hover:bg-secondary"
                    : isAnswer
                      ? "border-success/60 bg-success/10"
                      : isPicked
                        ? "border-danger/60 bg-danger/10"
                        : "border-border opacity-60";
                return (
                  <button
                    key={`${optionIndex}-${option}`}
                    type="button"
                    ref={optionIndex === 0 ? firstOptionRef : undefined}
                    disabled={result !== null}
                    onClick={() => setPicked(optionIndex)}
                    className={`rounded-chip border px-3 py-2 text-left text-sm ${style}`}
                  >
                    {option}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="flex flex-wrap gap-2">
            {result === null ? (
              <button
                type="button"
                onClick={check}
                disabled={picked === null}
                className={DRILL_PRIMARY}
              >
                Check
              </button>
            ) : finished ? (
              <Link href={freshHref} ref={anotherRef} className={DRILL_PRIMARY}>
                Another set
              </Link>
            ) : (
              <button type="button" ref={nextRef} onClick={next} className={DRILL_PRIMARY}>
                Next word
              </button>
            )}
          </div>

          {seen.length >= 3 && (
            <p className="text-xs text-muted-foreground">
              This set: {right} of {seen.length} right. A quarter of the misses on four options land
              correct by luck, which is why the standing number corrects for guessing and this one
              does not.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
