"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";

import { DRILL_PRIMARY, ScriptStanding } from "@/components/drills/ScriptStanding";
import { FeedbackFlag } from "@/components/feedback/FeedbackFlag";
import {
  CHAR_READ_ITEMS,
  CHAR_READ_PASS,
  CHAR_READ_POINT,
  readPracticeLog,
  recordPracticeAttempt,
  scriptProgress,
  type ScriptProgress,
} from "@/lib/drills/local-log";
import { gradeRecognition, type RecognitionResult } from "@/lib/drills/script-grade";
import type { ReadPrompt } from "@/lib/drills/script";

const VERDICT_COPY: Record<string, string> = {
  right: "Right reading.",
  tone: "Right syllable, wrong tone — you know which character this is, the tone did not come with it.",
  syllable: "Different syllable — this character has not stuck yet.",
  empty: "Nothing typed.",
};

/**
 * Reading recognition.
 *
 * One character, two answers: how it is read, and what it means. Both are
 * required, because the milestone is "correct pinyin and a usable gloss" — each
 * half is a different skill.
 *
 * The pinyin is typed rather than chosen. A four-option reading question can be
 * answered by elimination on the tone alone, and the tone is exactly what most
 * learners are missing.
 */
export function RecognitionDrill({
  items,
  band,
  label,
  seed,
}: {
  items: ReadPrompt[];
  band: number;
  label: string;
  seed: number;
}) {
  const [index, setIndex] = useState(0);
  const [typed, setTyped] = useState("");
  const [picked, setPicked] = useState<number | null>(null);
  const [result, setResult] = useState<RecognitionResult | null>(null);
  const [seen, setSeen] = useState<RecognitionResult[]>([]);
  const [progress, setProgress] = useState<ScriptProgress | null>(null);

  const current = items[index] ?? null;
  const finished = index === items.length - 1 && result !== null;
  /*
   * "Check" is replaced by "Next character" when the answer lands, so the
   * button holding focus disappears and the keyboard falls to <body>. Follow
   * the replacement, then the reading field of the next character.
   */
  const answerRef = useRef<HTMLInputElement | null>(null);
  const nextRef = useRef<HTMLButtonElement | null>(null);
  const anotherRef = useRef<HTMLAnchorElement | null>(null);
  const mounted = useRef(false);

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    if (result === null) answerRef.current?.focus({ preventScroll: true });
    else if (finished) anotherRef.current?.focus({ preventScroll: true });
    else nextRef.current?.focus({ preventScroll: true });
  }, [result, index, finished]);

  const refresh = useCallback(() => {
    setProgress(scriptProgress(readPracticeLog(), CHAR_READ_POINT, CHAR_READ_ITEMS));
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const check = useCallback(() => {
    if (!current || result) return;
    const graded = gradeRecognition(current, typed, picked);
    setResult(graded);
    setSeen((previous) => [...previous, graded]);
    recordPracticeAttempt({
      at: new Date().toISOString(),
      kind: "script",
      band,
      correct: graded.correct,
      point: CHAR_READ_POINT,
      exerciseId: current.hanzi,
    });
    refresh();
  }, [current, typed, picked, result, band, refresh]);

  const next = useCallback(() => {
    setIndex((value) => Math.min(value + 1, items.length - 1));
    setTyped("");
    setPicked(null);
    setResult(null);
  }, [items.length]);

  const summary = useMemo(() => {
    if (seen.length === 0) return null;
    const exact = seen.filter((entry) => entry.correct).length;
    const tones = seen.filter((entry) => entry.reading.verdict === "tone").length;
    return { exact, count: seen.length, tones };
  }, [seen]);

  if (!current) {
    return (
      <p className="rounded-chip border border-border bg-card p-4 text-sm text-muted-foreground">
        No characters are available for this band yet.
      </p>
    );
  }

  const freshHref = `/drills/characters?mode=read&band=${band}&seed=${seed + 1}`;

  return (
    <div className="space-y-4">
      <ScriptStanding
        progress={progress}
        required={CHAR_READ_ITEMS}
        pass={CHAR_READ_PASS}
        what="characters read"
        note={`Every bar met: ${CHAR_READ_ITEMS} distinct characters at ${Math.round(
          CHAR_READ_PASS * 100,
        )}%+ with the right reading and sense. The milestone is recorded in the atlas.`}
      />

      <div className="rounded-panel border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {label} · character {index + 1} of {items.length}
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
            <p lang="zh-CN" className="text-7xl leading-none">
              {current.hanzi}
            </p>
            {result && (
              <p className="mt-2 text-center text-sm text-muted-foreground">
                {result.reading.accepted.join(" · ")} — {current.gloss}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="reading-input" className="text-sm font-medium">
              How is it read?
            </label>
            <input
              id="reading-input"
              ref={answerRef}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                if (result) next();
                else if (picked !== null) check();
              }}
              readOnly={result !== null}
              autoFocus
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder="ma3 or mǎ"
              className="mt-1 w-full rounded-chip border border-border bg-background px-3 py-2 text-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Either notation. Any reading the syllabus gives this character counts.
            </p>
            {result && (
              <p
                className={
                  result.reading.verdict === "right"
                    ? "mt-1 text-sm text-success"
                    : "mt-1 text-sm text-danger"
                }
              >
                {VERDICT_COPY[result.reading.verdict]}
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
          <FeedbackFlag
            surface="drill"
            surfaceDetail="characters · read"
            exerciseId={current.id}
            prompt={`${current.hanzi}\n${current.readings.join(" / ")}\n${current.gloss}`}
            answer={`${typed} · ${picked === null ? "" : (current.glossOptions[picked] ?? "")}`}
            expected={`${current.pinyin} · ${current.gloss}`}
            label="Flag this character"
          />

          <div className="flex flex-wrap gap-2">
            {result === null ? (
              <button
                type="button"
                onClick={check}
                disabled={typed.trim().length === 0 || picked === null}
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
                Next character
              </button>
            )}
          </div>

          {summary && summary.count >= 3 && (
            <p className="text-xs text-muted-foreground">
              This set: {summary.exact} of {summary.count} right
              {summary.tones > 0
                ? `, and ${summary.tones} of the misses were a known character with the wrong tone.`
                : "."}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
