"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";

import { DRILL_PRIMARY, ScriptStanding } from "@/components/drills/ScriptStanding";
import { FeedbackFlag } from "@/components/feedback/FeedbackFlag";
import {
  CHAR_DECOMPOSE_ITEMS,
  CHAR_DECOMPOSE_PASS,
  CHAR_DECOMPOSE_POINT,
  CHAR_PHONETIC_POINT,
  readPracticeLog,
  recordPracticeAttempt,
  scriptProgress,
  type ScriptProgress,
} from "@/lib/drills/local-log";
import { gradeDecomposition, type DecompositionResult } from "@/lib/drills/script-grade";
import type { DecomposePrompt } from "@/lib/drills/script";

const ROLE_COPY: Record<string, string> = {
  semantic: "carries the meaning",
  phonetic: "suggests the sound",
  both: "meaning and sound",
  other: "shape",
};

const CUE_COPY: Record<string, string> = {
  exact: "the sound is the whole syllable",
  syllable: "the sound names the syllable",
  initial: "only the opening of the syllable",
  final: "only the ending of the syllable",
};

/**
 * Decomposition.
 *
 * An unseen character is shown and the learner picks the part that carries the
 * meaning. Where the sound component genuinely predicts the reading, they are
 * asked that too — and only then, because asking a learner to find the sound
 * cue in 继 (纟 + 𠃊 + 米) teaches a false rule.
 *
 * Both halves are recorded separately. The split is the diagnosis: a learner who
 * names the meaning part and misses the sound part is learning characters one at
 * a time instead of by sound family, which is the failure the atlas calls out by
 * name for exactly this milestone.
 */
export function DecompositionDrill({
  items,
  seed,
}: {
  items: DecomposePrompt[];
  seed: number;
}) {
  const [index, setIndex] = useState(0);
  const [meaningPicked, setMeaningPicked] = useState<number | null>(null);
  const [soundPicked, setSoundPicked] = useState<number | null>(null);
  const [result, setResult] = useState<DecompositionResult | null>(null);
  const [seen, setSeen] = useState<DecompositionResult[]>([]);
  const [progress, setProgress] = useState<ScriptProgress | null>(null);
  const [soundProgress, setSoundProgress] = useState<ScriptProgress | null>(null);

  const current = items[index] ?? null;
  const finished = index === items.length - 1 && result !== null;
  /*
   * Checking disables both option grids and swaps "Check" for "Next
   * character", so the button holding focus is gone and the keyboard falls to
   * <body>. Follow the replacement, then the first meaning option of the next
   * character.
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
    const log = readPracticeLog();
    setProgress(scriptProgress(log, CHAR_DECOMPOSE_POINT, CHAR_DECOMPOSE_ITEMS));
    setSoundProgress(scriptProgress(log, CHAR_PHONETIC_POINT, CHAR_DECOMPOSE_ITEMS));
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const check = useCallback(() => {
    if (!current || result) return;
    const graded = gradeDecomposition(current, meaningPicked, soundPicked);
    setResult(graded);
    setSeen((previous) => [...previous, graded]);

    const at = new Date().toISOString();
    recordPracticeAttempt({
      at,
      kind: "script",
      band: current.band,
      correct: graded.meaningRight === true,
      point: CHAR_DECOMPOSE_POINT,
      exerciseId: current.hanzi,
    });
    if (graded.soundRight !== null) {
      recordPracticeAttempt({
        at,
        kind: "script",
        band: current.band,
        correct: graded.soundRight,
        point: CHAR_PHONETIC_POINT,
        exerciseId: current.hanzi,
      });
    }
    refresh();
  }, [current, meaningPicked, soundPicked, result, refresh]);

  const next = useCallback(() => {
    setIndex((value) => Math.min(value + 1, items.length - 1));
    setMeaningPicked(null);
    setSoundPicked(null);
    setResult(null);
  }, [items.length]);

  const summary = useMemo(() => {
    if (seen.length === 0) return null;
    const meaning = seen.filter((entry) => entry.meaningRight === true).length;
    const asked = seen.filter((entry) => entry.soundRight !== null);
    const sound = asked.filter((entry) => entry.soundRight === true).length;
    return { meaning, asked: asked.length, sound, count: seen.length };
  }, [seen]);

  if (!current) {
    return (
      <p className="rounded-chip border border-border bg-card p-4 text-sm text-muted-foreground">
        No characters with a usable decomposition are available yet.
      </p>
    );
  }

  const needsSound = current.sound !== null;
  const canCheck = meaningPicked !== null && (!needsSound || soundPicked !== null);
  const freshHref = `/drills/characters?mode=decompose&seed=${seed + 1}`;

  return (
    <div className="space-y-4">
      <ScriptStanding
        progress={progress}
        required={CHAR_DECOMPOSE_ITEMS}
        pass={CHAR_DECOMPOSE_PASS}
        what="characters taken apart"
        note={`Every bar met: ${CHAR_DECOMPOSE_ITEMS} distinct characters at ${Math.round(
          CHAR_DECOMPOSE_PASS * 100,
        )}%+ with the meaning-bearing part named. The milestone is recorded in the atlas.`}
      />
      {soundProgress && soundProgress.characters >= CHAR_DECOMPOSE_ITEMS && (
        <p className="px-1 text-xs text-muted-foreground">
          Sound components: {soundProgress.correct} of {soundProgress.characters} (
          {Math.round(soundProgress.rate * 100)}%). A gap here and a strong meaning score is
          character-by-character learning, not a vocabulary problem.
        </p>
      )}

      <div className="rounded-panel border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Unseen character {index + 1} of {items.length}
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
                {current.pinyin} — {current.gloss}
              </p>
            )}
          </div>

          {current.meaning && (
            <fieldset>
              <legend className="text-sm font-medium">Which part carries the meaning?</legend>
              <div className="mt-2 grid grid-cols-4 gap-2">
                {current.meaning.options.map((glyph, optionIndex) => {
                  const isPicked = meaningPicked === optionIndex;
                  const isAnswer = optionIndex === current.meaning!.index;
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
                      key={`meaning-${optionIndex}-${glyph}`}
                      type="button"
                      ref={optionIndex === 0 ? firstOptionRef : undefined}
                      lang="zh-CN"
                      disabled={result !== null}
                      onClick={() => setMeaningPicked(optionIndex)}
                      className={`rounded-chip border px-2 py-3 text-3xl ${style}`}
                    >
                      {glyph}
                    </button>
                  );
                })}
              </div>
              {result && (
                <p
                  className={
                    result.meaningRight
                      ? "mt-1 text-sm text-success"
                      : "mt-1 text-sm text-danger"
                  }
                >
                  {result.meaningRight
                    ? `${current.meaning.answer} — ${current.meaning.answerMeaning}.`
                    : `${current.meaning.answer} — ${current.meaning.answerMeaning} is the meaning part.`}
                </p>
              )}
            </fieldset>
          )}

          {current.sound && (
            <fieldset>
              <legend className="text-sm font-medium">Which part carries the sound?</legend>
              <div className="mt-2 grid grid-cols-4 gap-2">
                {current.sound.options.map((glyph, optionIndex) => {
                  const isPicked = soundPicked === optionIndex;
                  const isAnswer = optionIndex === current.sound!.index;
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
                      key={`sound-${optionIndex}-${glyph}`}
                      type="button"
                      lang="zh-CN"
                      disabled={result !== null}
                      onClick={() => setSoundPicked(optionIndex)}
                      className={`rounded-chip border px-2 py-3 text-3xl ${style}`}
                    >
                      {glyph}
                    </button>
                  );
                })}
              </div>
              {result && (
                <p className="mt-1 text-sm text-muted-foreground">
                  {`${current.sound.answer} — ${CUE_COPY[current.sound.cue] ?? "a sound cue"}.`}
                </p>
              )}
            </fieldset>
          )}

          {result && (
            <div className="rounded-chip border border-border bg-background p-3">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                The whole character
              </p>
              <ul className="mt-1 space-y-0.5 text-sm">
                {current.components.map((component, partIndex) => (
                  <li key={`${partIndex}-${component.glyph}`} className="flex items-baseline gap-2">
                    <span lang="zh-CN" className="text-lg">
                      {component.glyph}
                    </span>
                    <span className="text-muted-foreground">
                      {`${ROLE_COPY[component.role] ?? "a part"} — ${component.meaning}`}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <FeedbackFlag
            surface="drill"
            surfaceDetail="characters · decompose"
            exerciseId={current.id}
            prompt={`${current.hanzi}\n${current.pinyin}\n${current.gloss}`}
            answer={[
              meaningPicked === null ? "" : (current.meaning?.options[meaningPicked] ?? ""),
              soundPicked === null ? "" : (current.sound?.options[soundPicked] ?? ""),
            ]
              .filter(Boolean)
              .join(" / ")}
            expected={[
              current.meaning?.answer ?? "",
              current.sound?.answer ?? "",
            ]
              .filter(Boolean)
              .join(" / ")}
            label="Flag this character"
          />

          <div className="flex flex-wrap gap-2">
            {result === null ? (
              <button type="button" onClick={check} disabled={!canCheck} className={DRILL_PRIMARY}>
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
              This set: {summary.meaning} of {summary.count} meaning parts right
              {summary.asked > 0
                ? `; ${summary.sound} of ${summary.asked} sound parts across the ${summary.asked} characters that had a predictive one.`
                : "."}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
