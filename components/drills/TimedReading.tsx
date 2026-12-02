"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { recordPracticeAttempt } from "@/lib/drills/local-log";
import {
  READING_PASS,
  READING_SENTENCES_POINT,
  formatClock,
  readingAllowanceMs,
  readingFloorMs,
  readingSittingTooFast,
  type ReadingPassageView,
} from "@/lib/reading/passage-shared";
import { cn } from "@/lib/utils";

const BUTTON =
  "inline-flex items-center justify-center rounded-chip border border-border bg-background px-3 py-2 text-sm font-medium transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-50";
const PRIMARY =
  "inline-flex items-center justify-center rounded-chip bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-60";

type Phase = "ready" | "reading" | "questions" | "done";

export interface TimedReadingProps {
  passage: ReadingPassageView;
  /** Point id logged with every attempt. */
  point?: string;
}

/**
 * One graded passage against a clock.
 *
 * The clock measures reading, not answering: it starts when the learner says
 * they are ready and stops when they say they have finished reading, and the
 * questions only appear after that. Timing the questions instead would reward
 * fast clicking, and leaving the clock running through the questions would make
 * every careful reader look slow.
 *
 * The passage stays on screen while the questions are answered, and the copy
 * says so. This is a comprehension test, not a memory test: the milestone asks
 * whether the text was understood, and looking back at a sentence is something
 * readers do.
 */
export function TimedReading({ passage, point = READING_SENTENCES_POINT }: TimedReadingProps) {
  const [phase, setPhase] = useState<Phase>("ready");
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [finishedAt, setFinishedAt] = useState<number | null>(null);
  const [now, setNow] = useState<number>(0);
  const [answers, setAnswers] = useState<Array<number | null>>(() =>
    new Array(passage.questions.length).fill(null),
  );
  const [submitted, setSubmitted] = useState(false);
  const [announcement, setAnnouncement] = useState("");

  const submittedRef = useRef(false);
  /*
   * Both transitions remove the button that was just pressed — "Start
   * reading", then "Submit answers" — and disable the controls behind it, so
   * focus would fall to <body> at the two moments the reader most needs to
   * know where they are. Focus the heading that replaced the button.
   */
  const questionsRef = useRef<HTMLHeadingElement | null>(null);
  const summaryRef = useRef<HTMLHeadingElement | null>(null);

  useEffect(() => {
    if (phase === "questions") questionsRef.current?.focus({ preventScroll: true });
    else if (phase === "done") summaryRef.current?.focus({ preventScroll: true });
  }, [phase]);

  // A different passage arrives as a new prop; nothing from the old one carries.
  useEffect(() => {
    setPhase("ready");
    setStartedAt(null);
    setFinishedAt(null);
    setNow(0);
    setAnswers(new Array(passage.questions.length).fill(null));
    setSubmitted(false);
    submittedRef.current = false;
    setAnnouncement("");
  }, [passage.id, passage.questions.length]);

  // Wall-clock elapsed, recomputed each second. Derived from the start stamp
  // rather than incremented, so a throttled background tab cannot under-count.
  useEffect(() => {
    if (phase !== "reading" || startedAt === null) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [phase, startedAt]);

  const elapsedMs = startedAt === null ? 0 : Math.max(0, (finishedAt ?? now ?? startedAt) - startedAt);
  const allowanceMs = readingAllowanceMs(passage.characters);
  const overTime = elapsedMs > allowanceMs;
  const answeredCount = answers.filter((value) => value !== null).length;
  const allAnswered = answeredCount === passage.questions.length;

  const correctCount = useMemo(
    () =>
      passage.questions.reduce(
        (count, question, index) => count + (answers[index] === question.answer ? 1 : 0),
        0,
      ),
    [answers, passage.questions],
  );

  const start = useCallback(() => {
    const stamp = Date.now();
    setStartedAt(stamp);
    setNow(stamp);
    setPhase("reading");
    setAnnouncement("Reading. The clock is running.");
  }, []);

  const finishReading = useCallback(() => {
    if (phase !== "reading" || startedAt === null) return;
    setFinishedAt(Date.now());
    setPhase("questions");
    setAnnouncement(`Reading time recorded. ${passage.questions.length} questions follow.`);
  }, [passage.questions.length, phase, startedAt]);

  const choose = useCallback(
    (index: number, option: number) => {
      if (submitted) return;
      setAnswers((previous) => {
        const next = [...previous];
        next[index] = option;
        return next;
      });
    },
    [submitted],
  );

  const submit = useCallback(() => {
    if (submittedRef.current || finishedAt === null || !allAnswered) return;
    submittedRef.current = true;

    const base = Date.now();
    let right = 0;
    passage.questions.forEach((question, index) => {
      const chosen = answers[index];
      const correct = chosen === question.answer;
      if (correct) right += 1;
      recordPracticeAttempt({
        at: new Date(base + index).toISOString(),
        kind: "reading",
        band: passage.band,
        correct,
        point,
        exerciseId: passage.id,
        passageChars: passage.characters,
        elapsedMs: Math.max(0, finishedAt - (startedAt ?? finishedAt)),
      });
    });

    setSubmitted(true);
    setPhase("done");
    setAnnouncement(
      `${right} of ${passage.questions.length} correct in ${formatClock(
        finishedAt - (startedAt ?? finishedAt),
      )}.`,
    );
  }, [allAnswered, answers, finishedAt, passage.band, passage.characters, passage.id, passage.questions, point, startedAt]);

  const restart = useCallback(() => {
    setPhase("ready");
    setStartedAt(null);
    setFinishedAt(null);
    setNow(0);
    setAnswers(new Array(passage.questions.length).fill(null));
    setSubmitted(false);
    submittedRef.current = false;
    setAnnouncement("");
  }, [passage.questions.length]);

  const readMs = finishedAt === null ? 0 : Math.max(0, finishedAt - (startedAt ?? finishedAt));
  const floorMs = readingFloorMs(passage.characters);
  const tooFast = submitted && readingSittingTooFast(readMs, passage.characters);
  const passed =
    submitted &&
    !tooFast &&
    readMs <= allowanceMs &&
    correctCount / passage.questions.length >= READING_PASS;

  return (
    <div className="space-y-4">
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>

      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
        <span className="font-medium">
          <span lang="zh-CN">{passage.title}</span>
        </span>
        <span className="tabular-nums text-muted-foreground">
          {passage.characters} characters · band {passage.band} ·{" "}
          {Math.round(allowanceMs / 1000)}s allowed
        </span>
      </div>

      {phase === "ready" ? (
        <section aria-labelledby="timed-reading-ready" className="rounded-chip border border-border bg-card p-5">
          <h2 id="timed-reading-ready" className="text-base font-semibold">
            Read it once, on the clock
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{passage.setting}</p>
          <ul className="mt-3 space-y-1 text-sm text-muted-foreground">
            <li>
              {passage.characters} characters, {Math.round(allowanceMs / 1000)} seconds — the
              milestone&rsquo;s 300 characters in four minutes, scaled to this passage.
            </li>
            <li>
              {passage.questions.length} comprehension questions afterwards. The passage stays on
              screen for them.
            </li>
            <li>No pinyin and no glossary while you read: that is the exercise.</li>
            <li>
              Faster than {Math.round(readingFloorMs(passage.characters) / 1000)} seconds is not
              counted: nobody reads this much that fast, and the passage stays visible for the
              questions.
            </li>
          </ul>
          <button type="button" onClick={start} className={cn(PRIMARY, "mt-4")}>
            Start reading
          </button>
          <p className="mt-2 text-xs text-muted-foreground">
            The clock starts now and stops when you press &ldquo;I&rsquo;ve finished&rdquo;. Leaving
            the tab does not pause it.
          </p>
        </section>
      ) : null}

      {phase === "reading" ? (
        <section aria-label="Passage" className="rounded-chip border border-border bg-card p-5">
          <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
            <span className="text-xs font-semibold uppercase tracking-wide text-primary">
              Reading
            </span>
            <span
              className={cn(
                "tabular-nums text-sm font-medium",
                overTime ? "text-destructive" : "text-muted-foreground",
              )}
            >
              {formatClock(elapsedMs)} / {formatClock(allowanceMs)}
            </span>
          </div>
          <div lang="zh-CN" className="mt-4 space-y-3 text-lg leading-loose">
            {passage.paragraphs.map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
          </div>
          <button type="button" onClick={finishReading} className={cn(PRIMARY, "mt-5")}>
            I&rsquo;ve finished reading
          </button>
        </section>
      ) : null}

      {phase === "questions" || phase === "done" ? (
        <>
          <section aria-label="Passage" className="rounded-chip border border-border bg-card p-5">
            <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
              <span className="text-xs font-semibold uppercase tracking-wide text-primary">
                The passage
              </span>
              <span
                className={cn(
                  "tabular-nums text-sm font-medium",
                  readMs > allowanceMs ? "text-destructive" : "text-muted-foreground",
                )}
              >
                read in {formatClock(readMs)}
              </span>
            </div>
            <div lang="zh-CN" className="mt-4 space-y-3 text-lg leading-loose">
              {passage.paragraphs.map((paragraph, index) => (
                <p key={index}>{paragraph}</p>
              ))}
            </div>
          </section>

          <section aria-labelledby="timed-reading-questions" className="space-y-4">
            <h2
              id="timed-reading-questions"
              ref={questionsRef}
              tabIndex={-1}
              className="text-base font-semibold outline-none"
            >
              {phase === "done" ? "Answers" : `Questions (${answeredCount} of ${passage.questions.length} answered)`}
            </h2>
            <ol className="space-y-4">
              {passage.questions.map((question, index) => {
                const chosen = answers[index];
                return (
                  <li key={question.id} className="rounded-chip border border-border bg-card p-4">
                    <p className="text-sm font-medium">
                      <span className="mr-2 tabular-nums text-muted-foreground">{index + 1}.</span>
                      {question.prompt}
                    </p>
                    <div role="radiogroup" aria-label={question.prompt} className="mt-2 grid gap-1.5">
                      {question.options.map((option, optionIndex) => {
                        const isAnswer = optionIndex === question.answer;
                        const isChosen = chosen === optionIndex;
                        const reveal = submitted;
                        return (
                          <button
                            key={option}
                            type="button"
                            role="radio"
                            aria-checked={isChosen}
                            disabled={submitted}
                            onClick={() => choose(index, optionIndex)}
                            className={cn(
                              "rounded-chip border px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                              !reveal && isChosen && "border-primary bg-primary/10 font-medium",
                              !reveal && !isChosen && "border-border bg-background hover:bg-secondary",
                              reveal && isAnswer && "border-success bg-success/10",
                              reveal && isChosen && !isAnswer && "border-destructive bg-destructive/10",
                              reveal && !isAnswer && !isChosen && "border-border bg-background opacity-60",
                            )}
                          >
                            {option}
                          </button>
                        );
                      })}
                    </div>
                    {submitted ? (
                      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                        {chosen === question.answer ? "Right. " : "Not this one. "}
                        <span lang="zh-CN">{question.because}</span>
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ol>

            {phase === "questions" ? (
              <button type="button" onClick={submit} disabled={!allAnswered} className={PRIMARY}>
                Submit answers
              </button>
            ) : null}
          </section>
        </>
      ) : null}

      {phase === "done" ? (
        <section
          aria-labelledby="timed-reading-summary"
          className="rounded-chip border border-border bg-card p-5"
        >
          <h2
            id="timed-reading-summary"
            ref={summaryRef}
            tabIndex={-1}
            className="text-base font-semibold outline-none"
          >
            {correctCount} of {passage.questions.length} · read in {formatClock(readMs)}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {tooFast
              ? `That was ${formatClock(readMs)} for ${passage.characters} characters, under the ${Math.round(
                  floorMs / 1000,
                )}s it takes anyone to read this much — around 300 characters a minute is already past native speed. Since the passage stays on screen, a clock this short says the text was read during the questions. Read it first next time and it counts; the score is kept either way.`
              : passed
              ? `That clears the milestone's own bar for this passage: ${Math.round(
                  READING_PASS * 100,
                )}% comprehension inside ${Math.round(allowanceMs / 1000)} seconds. One passage is a sitting, not proof of the level, so keep reading.`
              : correctCount / passage.questions.length < READING_PASS
                ? `Under the ${Math.round(READING_PASS * 100)}% bar. The sentences each answer was checked against are under the questions, so re-read before trying another passage.`
                : `Above the ${Math.round(READING_PASS * 100)}% bar, but ${formatClock(
                    readMs,
                  )} is over the ${Math.round(allowanceMs / 1000)}s this length allows. Understanding it slowly is real progress; it is not yet reading at this speed.`}
          </p>
          <details className="mt-4">
            <summary className="cursor-pointer py-1 text-sm font-medium">English translation</summary>
            <div className="mt-2 space-y-2 text-sm leading-relaxed text-muted-foreground">
              {passage.en.split(/\n{2,}/).map((paragraph, index) => (
                <p key={index}>{paragraph}</p>
              ))}
            </div>
          </details>
          {passage.names.length > 0 ? (
            <p className="mt-3 text-xs text-muted-foreground">
              Names:{" "}
              {passage.names.map((name) => (
                <span key={name.hanzi} className="mr-2">
                  <span lang="zh-CN">{name.hanzi}</span> ({name.pinyin}) {name.en}
                </span>
              ))}
            </p>
          ) : null}
          <button type="button" onClick={restart} className={cn(BUTTON, "mt-4")}>
            Read it again
          </button>
          <p className="mt-2 text-xs text-muted-foreground">
            Only the first sitting on a passage is evidence. After the answers are shown, a second
            attempt measures memory of this page.
          </p>
        </section>
      ) : null}
    </div>
  );
}
