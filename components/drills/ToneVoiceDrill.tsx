"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import {
  TONE_VOICE_POINT,
  gradeToneVoiceTrial,
  type ToneVoiceCoverage,
  type ToneVoiceTrial,
} from "@/lib/drills/tone-voices";
import { recordPracticeAttempt } from "@/lib/drills/local-log";
import { cn } from "@/lib/utils";

const BUTTON =
  "inline-flex items-center justify-center rounded-md border border-border bg-background px-3 py-2 text-sm font-medium transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-50";
const PRIMARY =
  "inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-60";

const TONE_SHORT = ["1st tone", "2nd tone", "3rd tone", "4th tone"] as const;

export interface ToneVoiceDrillProps {
  trials: ToneVoiceTrial[];
  coverage: ToneVoiceCoverage;
  /** Point id logged with every attempt. Defaults to the module's constant. */
  point?: string;
  initialSeed?: number;
  /** Logged with each attempt. The drill is not band-gated. */
  band?: number;
}

interface TrialResult {
  trial: ToneVoiceTrial;
  chosen: number;
  correct: boolean;
}

function percent(correct: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((correct / total) * 100);
}

/**
 * Four-option tone identification over recorded, unfamiliar talkers.
 *
 * The clip is the whole exercise: one syllable, one fixed voice, all four tones
 * on offer. Nothing about the syllable is shown until the answer, because the
 * characters and their pinyin give the tone away. The voice is withheld for the
 * same reason — a name makes a talker feel familiar even when the recording has
 * never been heard.
 */
export function ToneVoiceDrill({
  trials,
  coverage,
  point = TONE_VOICE_POINT,
  initialSeed = 1,
  band = 3,
}: ToneVoiceDrillProps) {
  const router = useRouter();
  const [currentTrials, setCurrentTrials] = useState<ToneVoiceTrial[]>(trials);
  const [trialIndex, setTrialIndex] = useState(0);
  const [chosenIndex, setChosenIndex] = useState<number | null>(null);
  const [results, setResults] = useState<TrialResult[]>([]);
  const [phase, setPhase] = useState<"drill" | "summary">("drill");
  const [seed, setSeed] = useState(initialSeed);
  const [announcement, setAnnouncement] = useState("");

  const audioRef = useRef<HTMLAudioElement | null>(null);

  const current = currentTrials[trialIndex] ?? null;
  const total = currentTrials.length;
  const answered = chosenIndex !== null;
  const correctCount = results.filter((result) => result.correct).length;
  const isCorrect = current && chosenIndex !== null ? chosenIndex === current.answerIndex : false;

  // A new server-rendered set arrives as new props; start it from the top.
  useEffect(() => {
    setCurrentTrials(trials);
    setTrialIndex(0);
    setChosenIndex(null);
    setResults([]);
    setSeed(initialSeed);
    setPhase("drill");
    setAnnouncement("");
  }, [trials, initialSeed]);

  const currentId = current?.id ?? null;

  // Play the clip once when the trial appears. The cleanup pauses the element
  // and drops the reference, so a clip cannot outlive its question.
  useEffect(() => {
    if (phase !== "drill" || !current || typeof window === "undefined") return;
    const element = new Audio(current.audio);
    audioRef.current?.pause();
    audioRef.current = element;
    void element.play().catch(() => {
      // Autoplay refusal is not an error the learner can act on; the replay
      // button is right there.
    });
    return () => {
      // Pause whatever is current (the clip, or a replay of it) and drop it.
      audioRef.current?.pause();
      audioRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentId, phase]);

  const replay = useCallback(() => {
    if (phase !== "drill" || !current || typeof window === "undefined") return;
    audioRef.current?.pause();
    const element = new Audio(current.audio);
    audioRef.current = element;
    void element.play().catch(() => {
      // Same as above: a blocked play is silent, not a failure state.
    });
  }, [current, phase]);

  const choose = useCallback(
    (index: number) => {
      if (!current || chosenIndex !== null) return;
      const correct = gradeToneVoiceTrial(current, index);
      recordPracticeAttempt({
        at: new Date().toISOString(),
        kind: "tone",
        band,
        correct,
        point,
        talker: current.talker,
        tones: [current.tone],
        exerciseId: current.id,
      });
      setChosenIndex(index);
      setResults((previous) => [...previous, { trial: current, chosen: index, correct }]);
      const revealed = `${current.hanzi}, ${current.pinyin}, ${
        TONE_SHORT[current.tone - 1]
      }, spoken by ${current.talkerLabel}.`;
      setAnnouncement(
        correct
          ? `Correct. ${revealed} Press Enter to continue.`
          : `Not quite. The syllable was ${revealed} You chose ${
              TONE_SHORT[index]
            }. Press Enter to continue.`,
      );
    },
    [band, chosenIndex, current, point],
  );

  const advance = useCallback(() => {
    if (chosenIndex === null || phase !== "drill") return;
    if (trialIndex >= currentTrials.length - 1) {
      setPhase("summary");
      setAnnouncement("Set complete.");
      return;
    }
    setTrialIndex((value) => value + 1);
    setChosenIndex(null);
    setAnnouncement("");
  }, [chosenIndex, currentTrials.length, phase, trialIndex]);

  const handlersRef = useRef({
    replay,
    choose,
    advance,
    answered,
    optionCount: 0,
  });
  handlersRef.current = {
    replay,
    choose,
    advance,
    answered,
    optionCount: current?.options.length ?? 0,
  };

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.isContentEditable) return;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (event.code === "Space" || event.key === " ") {
        event.preventDefault();
        handlersRef.current.replay();
        return;
      }
      if (event.key === "Enter") {
        if (handlersRef.current.answered) {
          event.preventDefault();
          handlersRef.current.advance();
        }
        return;
      }
      if (/^[1-4]$/.test(event.key)) {
        if (handlersRef.current.answered) return;
        const index = Number(event.key) - 1;
        if (index < handlersRef.current.optionCount) {
          event.preventDefault();
          handlersRef.current.choose(index);
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const tryAgain = useCallback(() => {
    const nextSeed = seed + 1;
    setSeed(nextSeed);
    router.push(`/drills/tones?seed=${nextSeed}`);
  }, [router, seed]);

  const talkersHeard = useMemo(
    () => new Set(results.map((result) => result.trial.talker)).size,
    [results],
  );

  if (currentTrials.length === 0) {
    return (
      <div className="space-y-3">
        <div aria-live="polite" className="sr-only">
          {announcement}
        </div>
        <div role="status" className="rounded-lg border border-border bg-card p-5">
          <p className="text-sm font-medium">The recorded tone clips are not in this build.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {coverage.ready
              ? `The clips exist (${coverage.clips} across ${coverage.talkers} talkers), but a 24-trial set could not be drawn from them.`
              : `This checkout has ${coverage.syllables} usable ${
                  coverage.syllables === 1 ? "syllable" : "syllables"
                } across ${coverage.talkers} ${
                  coverage.talkers === 1 ? "talker" : "talkers"
                } (${coverage.clips} four-tone ${
                  coverage.clips === 1 ? "clip" : "clips"
                }), so the drill has nothing to play.`}
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            The exercise has to be a fixed recording of a real talker. Browser speech
            synthesis is deliberately not used here: it would test whichever Mandarin
            voice the operating system happens to have, not the six unfamiliar talkers
            this drill is about.
          </p>
        </div>
      </div>
    );
  }

  if (phase === "summary") {
    const overall = percent(correctCount, results.length);
    return (
      <div className="space-y-4">
        <div aria-live="polite" className="sr-only">
          {announcement}
        </div>
        <section
          aria-labelledby="tone-voice-summary-heading"
          className="rounded-lg border border-border bg-card p-5"
        >
          <h2 id="tone-voice-summary-heading" className="text-xl font-semibold">
            Set complete
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {correctCount} of {results.length} correct ({overall}%) across {talkersHeard}{" "}
            {talkersHeard === 1 ? "voice" : "voices"}.
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            {overall >= 80
              ? "At or above the 80% screening bar for this set."
              : "Below the 80% screening bar for this set. Replay it before moving on."}
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            {results.length} trials over {talkersHeard}{" "}
            {talkersHeard === 1 ? "voice" : "voices"} is a screening test, not proof.
            It can show that you separate the four tones in these voices; it cannot
            certify every talker or every syllable.
          </p>

          <ul className="mt-4 divide-y divide-border">
            {results.map((result, index) => (
              <li
                key={`${result.trial.id}-${index}`}
                className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2 text-sm"
              >
                <span>
                  <span
                    className={cn(
                      "mr-2 text-xs font-semibold uppercase tracking-wide",
                      result.correct
                        ? "text-emerald-700 dark:text-emerald-300"
                        : "text-destructive",
                    )}
                  >
                    {result.correct ? "Right" : "Miss"}
                  </span>
                  <span lang="zh-CN" className="font-medium">
                    {result.trial.hanzi}
                  </span>{" "}
                  <span>{result.trial.pinyin}</span>{" "}
                  <span className="text-muted-foreground">
                    · {TONE_SHORT[result.trial.tone - 1]}
                  </span>
                </span>
                <span className="text-xs text-muted-foreground">
                  {result.trial.talkerLabel}
                  {result.correct ? "" : ` · you chose ${TONE_SHORT[result.chosen]}`}
                </span>
              </li>
            ))}
          </ul>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button type="button" onClick={tryAgain} className={PRIMARY}>
              Try again
            </button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            A new seed draws a fresh set of trials from the same recorded voices.
          </p>
        </section>
      </div>
    );
  }

  if (!current) return null;

  return (
    <div className="space-y-4">
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>

      <p className="text-xs text-muted-foreground">
        {total} trials, cycling through the recorded voices. All four tones are always
        options, so chance is 25%.
      </p>

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-medium tabular-nums">
          Trial {trialIndex + 1} of {total}
        </span>
        <span className="tabular-nums text-muted-foreground">{correctCount} correct</span>
      </div>

      <div
        className="h-1 w-full overflow-hidden rounded-full bg-secondary dark:bg-slate-800"
        role="progressbar"
        aria-label="Set progress"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={trialIndex}
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-200"
          style={{ width: `${percent(trialIndex, total)}%` }}
        />
      </div>

      <section aria-label="Prompt" className="rounded-lg border border-border bg-card p-5 text-center">
        <p className="text-xs font-semibold uppercase tracking-wide text-primary">
          Tone identification
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          One recorded syllable in one unfamiliar voice. Which tone did you hear?
        </p>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <button type="button" onClick={replay} className={PRIMARY}>
            Hear it again
          </button>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          There is no speed control: the clips play at natural speed. Space replays.
          Keys 1 to 4 choose. Enter continues.
        </p>
      </section>

      <div role="group" aria-label="Choose the tone you heard" className="grid gap-2">
        {current.options.map((option, index) => {
          const isAnswer = index === current.answerIndex;
          const isWrongChoice = answered && index === chosenIndex && !isAnswer;
          return (
            <button
              key={option}
              type="button"
              onClick={() => choose(index)}
              disabled={answered}
              aria-pressed={chosenIndex === index}
              className={cn(
                "flex-1 rounded-lg border px-3 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                !answered && "border-border bg-background hover:border-primary/60 hover:bg-secondary",
                answered && isAnswer && "border-emerald-600 bg-emerald-500/10",
                isWrongChoice && "border-destructive bg-destructive/10",
                answered && !isAnswer && !isWrongChoice && "border-border bg-background opacity-60",
              )}
            >
              <span className="mr-2 text-xs tabular-nums text-muted-foreground">
                {index + 1}
              </span>
              <span className="text-sm leading-relaxed">{option}</span>
            </button>
          );
        })}
      </div>

      {answered ? (
        <section
          className={cn(
            "rounded-lg border p-4",
            isCorrect
              ? "border-emerald-600 bg-emerald-500/10"
              : "border-destructive bg-destructive/10",
          )}
        >
          <p
            className={cn(
              "font-medium",
              isCorrect ? "text-emerald-800 dark:text-emerald-300" : "text-destructive",
            )}
          >
            {isCorrect ? "Correct" : "Not quite"}
          </p>
          <p className="mt-1 text-sm">
            <span lang="zh-CN" className="text-lg font-semibold">
              {current.hanzi}
            </span>{" "}
            <span>{current.pinyin}</span>
            {current.gloss ? (
              <span className="text-muted-foreground"> · {current.gloss}</span>
            ) : null}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {TONE_SHORT[current.tone - 1]}, spoken by {current.talkerLabel}.
            {isCorrect ? "" : ` You chose ${TONE_SHORT[chosenIndex]}.`}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={replay}
              className={BUTTON}
              aria-label="Hear the syllable again"
            >
              Hear it again
            </button>
            <button type="button" onClick={advance} className={PRIMARY}>
              {trialIndex >= total - 1 ? "See summary" : "Next trial"}
            </button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Press Enter to continue.</p>
        </section>
      ) : (
        <p className="text-sm text-muted-foreground">
          Choose the tone. Guess rather than stall: a miss still teaches the contrast.
        </p>
      )}
    </div>
  );
}
