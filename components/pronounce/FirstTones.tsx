"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";

import { ToneContour } from "@/components/audio/ToneContour";
import { toneTemplate } from "@/lib/audio/types";
import { recordPracticeAttempt } from "@/lib/drills/local-log";
import {
  FIRST_TONE_POINT,
  buildFirstToneTrials,
  clipAt,
  gradeFirstTone,
  teachingOrder,
  toneInstruction,
  toneName,
  tonePinyinName,
  type FirstTone,
  type FirstToneClip,
  type FirstToneTrial,
  type FirstToneWord,
} from "@/lib/pronunciation/first-tones";
import { cn } from "@/lib/utils";

const prim =
  "inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-60";
const ghost =
  "inline-flex items-center justify-center rounded-md border border-border bg-background px-3 py-2 text-sm font-medium transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

const PAIR_TRIALS = 6;
const FOUR_TRIALS = 8;

type Stage = "learn" | "pairs" | "four" | "done";

interface Props {
  words: FirstToneWord[];
  /** Tone-stripped pinyin the lesson is built on, e.g. "ma". */
  syllable: string;
  /** Recorded clips available for this syllable. */
  clipCount: number;
}

/**
 * First sounds, as a lesson rather than a quiz.
 *
 * A learner arriving with no Mandarin hears the same syllable four ways, one
 * tone at a time with the contour drawn, then picks between two, then four. The
 * two-option stage exists because the four-option stage has a 25% floor: without
 * an intermediate rung, a beginner's first honest score is a guess.
 *
 * Every clip is a recorded talker. When the corpus is missing, the page says so
 * and links to the browser fallback instead of quietly substituting a system
 * voice — the test would then be a different test.
 */
export function FirstTones({ words, syllable, clipCount }: Props) {
  const ordered = useMemo(() => teachingOrder(words), [words]);
  const [stage, setStage] = useState<Stage>("learn");
  const [voiceIndex, setVoiceIndex] = useState(0);
  const [said, setSaid] = useState<Record<number, boolean>>({});
  const [playingTone, setPlayingTone] = useState<FirstTone | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const sequenceRef = useRef(0);

  const stop = useCallback(() => {
    sequenceRef.current += 1;
    audioRef.current?.pause();
    audioRef.current = null;
    setPlayingTone(null);
  }, []);

  useEffect(() => stop, [stop]);

  const playClip = useCallback(
    (clip: FirstToneClip | null, tone: FirstTone | null = null) => {
      if (!clip || typeof window === "undefined") return;
      stop();
      const element = new Audio(clip.file);
      audioRef.current = element;
      setPlayingTone(tone);
      element.addEventListener("ended", () => {
        if (audioRef.current === element) setPlayingTone(null);
      });
      void element.play().catch(() => {
        // Autoplay refusal is not an error the learner can act on.
        setPlayingTone(null);
      });
    },
    [stop],
  );

  const playSequence = useCallback(
    (clips: Array<{ clip: FirstToneClip; tone: FirstTone }>) => {
      if (typeof window === "undefined" || clips.length === 0) return;
      stop();
      const token = sequenceRef.current;
      const at = (index: number) => {
        if (sequenceRef.current !== token) return;
        const entry = clips[index];
        if (!entry) {
          setPlayingTone(null);
          return;
        }
        const element = new Audio(entry.clip.file);
        audioRef.current = element;
        setPlayingTone(entry.tone);
        element.addEventListener("ended", () => {
          if (sequenceRef.current === token) at(index + 1);
        });
        void element.play().catch(() => {
          if (sequenceRef.current === token) at(index + 1);
        });
      };
      at(0);
    },
    [stop],
  );

  const hearAll = useCallback(() => {
    const clips = ordered
      .map((word) => ({ clip: clipAt(word, voiceIndex), tone: word.tone }))
      .filter((entry): entry is { clip: FirstToneClip; tone: FirstTone } => Boolean(entry.clip));
    setAnnouncement(
      `Four tones on ${syllable}: ${ordered.map((word) => `${word.pinyin}, ${toneName(word.tone)}`).join("; ")}.`,
    );
    playSequence(clips);
  }, [ordered, playSequence, syllable, voiceIndex]);

  const allSaid = ordered.every((word) => said[word.tone]);

  // --- Graded stages -------------------------------------------------------

  const pairTrials = useMemo(
    () => buildFirstToneTrials({ words: ordered, count: PAIR_TRIALS, options: 2, seed: 31 }),
    [ordered],
  );
  const fourTrials = useMemo(
    () => buildFirstToneTrials({ words: ordered, count: FOUR_TRIALS, options: 4, seed: 71 }),
    [ordered],
  );

  const trials = stage === "pairs" ? pairTrials : stage === "four" ? fourTrials : [];
  const [trialIndex, setTrialIndex] = useState(0);
  const [chosen, setChosen] = useState<FirstTone | null>(null);
  const [results, setResults] = useState<Array<{ trial: FirstToneTrial; chosen: FirstTone; correct: boolean }>>([]);

  const current = trials[trialIndex] ?? null;
  const answered = chosen !== null;
  const isRight = current !== null && chosen !== null && gradeFirstTone(current, chosen);

  useEffect(() => {
    if (!current || typeof window === "undefined") return;
    playClip({ file: current.file, talker: current.talker, talkerLabel: current.talkerLabel }, current.tone);
    // Play once when the trial appears; replays are explicit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id]);

  const replay = useCallback(() => {
    if (!current) return;
    playClip(
      { file: current.file, talker: current.talker, talkerLabel: current.talkerLabel },
      current.tone,
    );
  }, [current, playClip]);

  const choose = useCallback(
    (tone: FirstTone) => {
      if (!current || chosen !== null) return;
      const correct = gradeFirstTone(current, tone);
      recordPracticeAttempt({
        at: new Date().toISOString(),
        kind: "tone",
        band: 1,
        correct,
        point: FIRST_TONE_POINT,
        talker: current.talker,
        tones: [current.tone],
        exerciseId: current.id,
      });
      setChosen(tone);
      setResults((previous) => [...previous, { trial: current, chosen: tone, correct }]);
      setAnnouncement(
        correct
          ? `Correct. ${current.hanzi}, ${current.pinyin}, ${toneName(current.tone)}. Press Enter to continue.`
          : `Not quite. It was ${current.hanzi}, ${current.pinyin}, ${toneName(current.tone)}. You chose ${toneName(tone)}. Press Enter to continue.`,
      );
    },
    [chosen, current],
  );

  const advance = useCallback(() => {
    if (chosen === null) return;
    const end = trials.length - 1;
    if (trialIndex >= end) {
      setTrialIndex(0);
      setChosen(null);
      if (stage === "pairs") {
        setStage("four");
        setResults([]);
        setAnnouncement("Now all four tones. Chance is one in four.");
      } else {
        setStage("done");
        setAnnouncement("Lesson complete.");
      }
      return;
    }
    setTrialIndex((value) => value + 1);
    setChosen(null);
    setAnnouncement("");
  }, [chosen, stage, trialIndex, trials.length]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.isContentEditable) return;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (stage !== "pairs" && stage !== "four") return;

      if (event.code === "Space") {
        event.preventDefault();
        replay();
        return;
      }
      if (event.key === "Enter") {
        if (answered) {
          event.preventDefault();
          advance();
        }
        return;
      }
      if (/^[1-4]$/.test(event.key)) {
        if (answered || !current) return;
        const index = Number(event.key) - 1;
        const tone = current.options[index];
        if (tone) {
          event.preventDefault();
          choose(tone);
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [advance, answered, choose, current, replay, stage]);

  const startGraded = () => {
    stop();
    setStage("pairs");
    setTrialIndex(0);
    setChosen(null);
    setResults([]);
    setAnnouncement("Two tones at a time. Listen for the direction, not the meaning.");
  };

  const talkersHeard = useMemo(
    () => new Set(results.map((result) => result.trial.talker)).size,
    [results],
  );
  const correctCount = results.filter((result) => result.correct).length;

  if (ordered.length < 4 || clipCount < 8) {
    return (
      <div role="status" className="rounded-lg border border-border bg-card p-5">
        <p className="text-sm font-medium">The recorded tone clips are not in this build.</p>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          This lesson needs the same syllable in all four tones, recorded by several
          talkers. Run{" "}
          <code className="rounded bg-secondary px-1 py-0.5 text-xs">
            npx tsx scripts/generate-tone-voices.ts
          </code>{" "}
          and reload. A synthesized substitute is deliberately not used here: it would
          teach one machine voice and then grade every real one as wrong.
        </p>
        <Link href="/drills/tone?band=1" className={cn(prim, "mt-4")}>
          Try the tone drill instead
        </Link>
      </div>
    );
  }

  if (stage === "done") {
    const overall = results.length === 0 ? 0 : Math.round((correctCount / results.length) * 100);
    const missed = results.filter((result) => !result.correct);
    return (
      <section aria-labelledby="done-heading" className="rounded-lg border border-border bg-card p-5">
        <div aria-live="polite" className="sr-only">
          {announcement}
        </div>
        <h2 id="done-heading" className="text-xl font-semibold">
          You can hear the difference
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {correctCount} of {results.length} correct ({overall}%) across {talkersHeard}{" "}
          {talkersHeard === 1 ? "voice" : "voices"}.
        </p>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {overall >= 75
            ? "That is enough to start. Unit 1 is waiting, and every word in it will use these four shapes."
            : "Below three quarters, so slow down and run the ear stage again. Starting words now would mean guessing the tone on each one, and a guessed tone is a word you will have to relearn."}
        </p>
        {missed.length > 0 ? (
          <div className="mt-4">
            <h3 className="text-sm font-medium">What slipped</h3>
            <ul className="mt-2 divide-y divide-border text-sm">
              {missed.map((result, index) => (
                <li key={`${result.trial.id}-${index}`} className="flex flex-wrap items-baseline justify-between gap-2 py-1.5">
                  <span>
                    <span lang="zh-CN" className="font-medium">{result.trial.hanzi}</span>{" "}
                    {result.trial.pinyin}{" "}
                    <span className="text-muted-foreground">· {toneName(result.trial.tone)}</span>
                  </span>
                  <span className="text-xs text-muted-foreground">
                    you chose {toneName(result.chosen)} · {result.trial.talkerLabel}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className="mt-5 flex flex-wrap gap-2">
          <Link href="/hsk/unit/hsk1-u001" className={prim}>
            Start Unit 1 →
          </Link>
          <button type="button" className={ghost} onClick={() => { setStage("learn"); setSaid({}); setResults([]); setChosen(null); }}>
            Run the lesson again
          </button>
        </div>
      </section>
    );
  }

  if (stage === "pairs" || stage === "four") {
    if (!current) return null;
    return (
      <div className="space-y-4">
        <div aria-live="polite" className="sr-only">{announcement}</div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="font-medium tabular-nums">
            {stage === "pairs" ? "Two tones" : "All four tones"} · {trialIndex + 1} of {trials.length}
          </span>
          <span className="tabular-nums text-muted-foreground">{correctCount} correct</span>
        </div>

        <section className="rounded-lg border border-border bg-card p-5 text-center">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            {stage === "pairs" ? "Which of these two?" : "Which tone?"}
          </p>
          <div className="mt-3 flex justify-center">
            <button type="button" onClick={replay} className={prim}>
              Hear it again
            </button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Space replays. Keys 1–{current.options.length} choose. Enter continues.
          </p>
        </section>

        <div role="group" aria-label="Choose the tone you heard" className="grid gap-2 sm:grid-cols-2">
          {current.options.map((tone, index) => {
            const answer = tone === current.tone;
            const wrongPick = answered && tone === chosen && !answer;
            return (
              <button
                key={tone}
                type="button"
                onClick={() => choose(tone)}
                disabled={answered}
                aria-pressed={chosen === tone}
                className={cn(
                  "rounded-lg border px-3 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                  !answered && "border-border bg-background hover:border-primary/60 hover:bg-secondary",
                  answered && answer && "border-emerald-600 bg-emerald-500/10",
                  wrongPick && "border-destructive bg-destructive/10",
                  answered && !answer && !wrongPick && "border-border bg-background opacity-60",
                )}
              >
                <span className="mr-2 text-xs tabular-nums text-muted-foreground">{index + 1}</span>
                <span className="text-sm leading-relaxed">
                  {tonePinyinName(tone)} · {toneName(tone)}
                </span>
                <ToneContour points={toneTemplate(tone)} tone={tone} height={54} active={tone === current.tone && answered} />
              </button>
            );
          })}
        </div>

        {answered ? (
          <section
            className={cn(
              "rounded-lg border p-4",
              isRight ? "border-emerald-600 bg-emerald-500/10" : "border-destructive bg-destructive/10",
            )}
          >
            <p className={cn("font-medium", isRight ? "text-emerald-800 dark:text-emerald-300" : "text-destructive")}>
              {isRight ? "Correct" : "Not quite"}
            </p>
            <p className="mt-1 text-sm">
              <span lang="zh-CN" className="text-lg font-semibold">{current.hanzi}</span>{" "}
              {current.pinyin}
              <span className="text-muted-foreground"> · {current.gloss}</span>
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {toneName(current.tone)}, spoken by {current.talkerLabel}.
              {isRight ? "" : ` You chose ${toneName(chosen!)}.`}
            </p>
            <p className="mt-1 text-sm leading-relaxed">
              {toneInstruction(current.tone)}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={replay} className={ghost}>Hear it again</button>
              <button type="button" onClick={advance} className={prim}>
                {trialIndex >= trials.length - 1
                  ? stage === "pairs"
                    ? "Now all four"
                    : "Finish"
                  : "Next"}
              </button>
            </div>
          </section>
        ) : (
          <p className="text-sm text-muted-foreground">
            Guess rather than stall. A miss still teaches the contrast.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div aria-live="polite" className="sr-only">{announcement}</div>

      <section className="rounded-lg border border-border bg-card p-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-primary">Step 1 · hear the set</p>
        <h2 className="mt-1 text-lg font-semibold">
          One syllable. Four meanings. Only pitch changes.
        </h2>
        <p className="mt-2 text-sm leading-relaxed">
          Mandarin uses pitch the way English uses it for surprise or annoyance — except
          that in Mandarin it changes <em>which word</em> you said.{" "}
          <span lang="zh-CN" className="font-medium">{syllable}</span> said four ways is four
          different words.
        </p>

        <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {ordered.map((word) => (
            <li
              key={word.tone}
              lang="zh-CN"
              className={cn(
                "rounded-lg border px-2 py-3 text-center transition-colors",
                playingTone === word.tone
                  ? "border-primary bg-primary/10"
                  : "border-border bg-background",
              )}
            >
              <span className="block text-3xl font-semibold leading-none">{word.hanzi}</span>
              <span className="mt-1.5 block text-xs text-muted-foreground">{word.pinyin}</span>
              <span className="mt-0.5 block text-[11px] leading-tight text-muted-foreground">{word.gloss}</span>
            </li>
          ))}
        </ul>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="button" onClick={hearAll} className={prim}>
            Hear all four
          </button>
          <button
            type="button"
            className={ghost}
            onClick={() => {
              const next = (voiceIndex + 1) % Math.max(1, ordered[0]?.clips.length ?? 1);
              setVoiceIndex(next);
              const label = ordered[0]?.clips[next]?.talkerLabel;
              if (label) setAnnouncement(`Now a different voice: ${label}.`);
            }}
          >
            Change voice ({ordered[0]?.clips[voiceIndex]?.talkerLabel ?? "—"})
          </button>
          <span className="text-xs text-muted-foreground">
            {ordered[0]?.clips.length ?? 0} recorded voices for this syllable
          </span>
        </div>
      </section>

      <section aria-labelledby="one-by-one-heading" className="space-y-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">Step 2 · one at a time</p>
          <h2 id="one-by-one-heading" className="mt-1 text-lg font-semibold">
            Say each one out loud before moving on
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Hearing a tone is not the same skill as producing it. Tick a tone only once
            you have copied it with your own voice.
          </p>
        </div>

        <ul className="space-y-3">
          {ordered.map((word) => {
            const clip = clipAt(word, voiceIndex);
            return (
              <li key={word.tone} className="rounded-lg border border-border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">
                      {tonePinyinName(word.tone)} · {toneName(word.tone)}
                    </p>
                    <p className="mt-1 text-sm">
                      <span lang="zh-CN" className="text-2xl font-semibold">{word.hanzi}</span>{" "}
                      <span className="text-muted-foreground">{word.pinyin} · {word.gloss}</span>
                    </p>
                  </div>
                  <div className="w-40 shrink-0">
                    <ToneContour points={toneTemplate(word.tone)} tone={word.tone} height={72} active={playingTone === word.tone} />
                  </div>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{toneInstruction(word.tone)}</p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button type="button" className={prim} onClick={() => playClip(clip, word.tone)}>
                    Hear it
                  </button>
                  <button
                    type="button"
                    className={ghost}
                    onClick={() => playClip(clipAt(word, voiceIndex + 1), word.tone)}
                  >
                    Another voice
                  </button>
                  <label className="ml-auto inline-flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={Boolean(said[word.tone])}
                      onChange={(event) =>
                        setSaid((previous) => ({ ...previous, [word.tone]: event.target.checked }))
                      }
                      className="h-4 w-4 rounded border-border"
                    />
                    I said it
                  </label>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
        <button type="button" onClick={startGraded} className={prim} disabled={!allSaid}>
          {allSaid ? "Start listening check →" : "Say all four to continue"}
        </button>
        <span className="text-xs text-muted-foreground">
          Six two-tone trials, then eight four-tone trials. About two minutes.
        </span>
      </div>
    </div>
  );
}
