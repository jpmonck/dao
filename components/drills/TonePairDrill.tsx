"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { ToneContour } from "@/components/audio/ToneContour";
import { FeedbackFlag } from "@/components/feedback/FeedbackFlag";
import { recordPracticeAttempt } from "@/lib/drills/local-log";
import { describeFailure } from "@/lib/net/transport";
import {
  describeConfusion,
  describeSequenceMiss,
  formatTonePattern,
  scoreAnswer,
  toneName,
  type TonePairTrial,
} from "@/lib/drills/minimal-pairs";
import type { RecordedPrompt } from "@/lib/drills/tone-pair-audio";
import { cn } from "@/lib/utils";

type VoiceState = "pending" | "ready" | "missing";
type ContrastSize = 1 | 2;

export interface TonePairDrillProps {
  trials: TonePairTrial[];
  /** Used only to request a fresh set from the API. */
  band?: number;
  count?: number;
  initialSeed?: number;
  /** One-syllable tone contrasts (default) or two-syllable sequences. */
  syllables?: ContrastSize;
  /** Tones to bias new sets toward, from the planner's weakness repair. */
  focus?: number[];
}

interface TrialResult {
  id: string;
  tones: number[];
  correct: boolean;
}

const OPTION_RATES = [0.82, 0.9, 0.98];

function percent(correct: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((correct / total) * 100);
}

/** ToneContour only accepts validated tone slots. */
function toneSlot(tone: number): 1 | 2 | 3 | 4 {
  return tone === 1 || tone === 2 || tone === 3 || tone === 4 ? tone : 4;
}

/** "third tone" for one syllable, "2–3" for a pattern. */
function patternLabel(tones: readonly number[]): string {
  return tones.length <= 1 ? toneName(tones[0] ?? 0) : formatTonePattern(tones);
}

function describeMiss(expected: readonly number[], chosen: readonly number[]): string {
  if (expected.length > 1) return describeSequenceMiss(expected, chosen);
  return describeConfusion([chosen[0] ?? 0, expected[0] ?? 0]);
}

function TonePattern({ tones, active, height }: { tones: number[]; active?: boolean; height: number }) {
  return (
    <div className="flex gap-2">
      {tones.map((tone, index) => (
        <div key={index} className="min-w-0 flex-1">
          <p className="text-xs text-muted-foreground">
            {index === 0 ? "first" : "second"} · {toneName(tone)}
          </p>
          <ToneContour
            tone={toneSlot(tone)}
            label={index === 0 ? "syllable 1" : "syllable 2"}
            active={active}
            height={height}
          />
        </div>
      ))}
    </div>
  );
}

/**
 * Tone minimal-pair drill.
 *
 * One-syllable trials train the four-way pitch contrast. Two-syllable trials
 * train tone sequences, where sandhi and sequence memory live; those labels are
 * surface tones (3-3 is shown as 2-3) because that is what the audio says.
 *
 * HVPT needs more than one talker, so every installed Mandarin voice is
 * rotated across trials at slightly different rates.
 */
export function TonePairDrill({
  trials,
  band,
  count = 10,
  initialSeed = 1,
  syllables = 1,
  focus = [],
}: TonePairDrillProps) {
  const [currentTrials, setCurrentTrials] = useState<TonePairTrial[]>(trials);
  const [trialIndex, setTrialIndex] = useState(0);
  const [chosenIndex, setChosenIndex] = useState<number | null>(null);
  const [results, setResults] = useState<TrialResult[]>([]);
  const [phase, setPhase] = useState<"drill" | "summary">("drill");
  const [seed, setSeed] = useState(initialSeed);
  const [mode, setMode] = useState<ContrastSize>(syllables);
  const [announcement, setAnnouncement] = useState("");
  const [voiceState, setVoiceState] = useState<VoiceState>("pending");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedLoad, setFailedLoad] = useState<{ seed: number; mode: ContrastSize } | null>(
    null,
  );

  const voiceStateRef = useRef<VoiceState>("pending");
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const mountedRef = useRef(true);
  /**
   * One reusable element for recorded prompts.
   *
   * A recorded trial must never fall through to `speechSynthesis`: the point of
   * the clip is that it is the same voice on every device. Reusing a single
   * element also stops a fast "next trial" from leaving a previous clip playing
   * underneath the new one.
   */
  const clipRef = useRef<HTMLAudioElement | null>(null);

  const current = currentTrials[trialIndex] ?? null;
  const total = currentTrials.length;
  const answered = chosenIndex !== null;
  const score = current && answered ? scoreAnswer(current, chosenIndex) : null;
  const promptTones = current?.prompt.tones ?? [];
  const expectedTones = score?.expected?.tones ?? promptTones;
  const chosenTones = score?.chosen?.tones ?? [];
  const correctCount = results.filter((result) => result.correct).length;
  const isSequence = (current?.prompt.tones.length ?? mode) > 1;
  /** The clip for this trial, when the syllable was recorded. */
  const recording =
    (current as (TonePairTrial & { recorded?: RecordedPrompt | null }) | null)?.recorded ??
    null;
  const hasRecording = recording !== null;

  // A new server render (for example, a band link) replaces the set.
  useEffect(() => {
    setCurrentTrials(trials);
    setTrialIndex(0);
    setChosenIndex(null);
    setResults([]);
    setSeed(initialSeed);
    setMode(syllables);
    setPhase("drill");
    setAnnouncement("");
    setError(null);
    setFailedLoad(null);
  }, [initialSeed, syllables, trials]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      // A clip left playing after navigation keeps talking over the next page.
      clipRef.current?.pause();
    };
  }, []);

  // Match the audio player's voice policy: use a Mandarin voice when one is
  // installed, otherwise stay text-only. HVPT calls for more than one talker,
  // so we rotate every installed Mandarin voice across trials.
  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      voiceStateRef.current = "missing";
      setVoiceState("missing");
      return;
    }

    const synth = window.speechSynthesis;
    let disposed = false;

    const pickVoices = () => {
      const voices = synth.getVoices();
      const mandarin = voices.filter((voice) =>
        voice.lang.toLowerCase().startsWith("zh"),
      );
      voicesRef.current = mandarin;

      const next: VoiceState =
        mandarin.length > 0 ? "ready" : voices.length > 0 ? "missing" : "pending";
      voiceStateRef.current = next;
      if (!disposed) setVoiceState(next);
    };

    pickVoices();
    synth.addEventListener("voiceschanged", pickVoices);

    return () => {
      disposed = true;
      synth.removeEventListener("voiceschanged", pickVoices);
      synth.cancel();
    };
  }, []);

  const speakPrompt = useCallback((trial: TonePairTrial, index: number) => {
    if (typeof window === "undefined") return;

    // A recorded prompt is the whole point: play the clip and never substitute
    // a system voice, which is a different talker on every machine.
    const recorded = (trial as TonePairTrial & { recorded?: { audio: string } | null })
      .recorded;
    if (recorded) {
      if (!clipRef.current) clipRef.current = new Audio();
      const clip = clipRef.current;
      if (clip.getAttribute("src") !== recorded.audio) {
        clip.setAttribute("src", recorded.audio);
        clip.load();
      }
      clip.currentTime = 0;
      void clip.play().catch(() => {
        // Autoplay policy can refuse the first play before any interaction.
        // The learner has "Play prompt" and Space, so this is not an error.
      });
      return;
    }

    if (!("speechSynthesis" in window)) return;
    if (typeof SpeechSynthesisUtterance === "undefined") return;
    if (voiceStateRef.current === "missing") return;

    const synth = window.speechSynthesis;
    synth.cancel();

    const utterance = new SpeechSynthesisUtterance(trial.prompt.hanzi);
    utterance.lang = "zh-CN";
    utterance.rate = OPTION_RATES[index % OPTION_RATES.length];

    const voices = voicesRef.current;
    if (voices.length > 0) {
      utterance.voice = voices[index % voices.length];
    }

    // Keep a reference so the browser does not collect an in-flight utterance.
    utteranceRef.current = utterance;
    synth.speak(utterance);
  }, []);

  const replay = useCallback(() => {
    if (phase !== "drill" || !current) return;
    speakPrompt(current, trialIndex);
  }, [current, phase, speakPrompt, trialIndex]);

  const choose = useCallback(
    (index: number) => {
      if (!current || chosenIndex !== null) return;

      const result = scoreAnswer(current, index);
      const tones = [...current.prompt.tones];
      recordPracticeAttempt({
        at: new Date().toISOString(),
        kind: "tone",
        band: band ?? 1,
        correct: result.correct,
        tones,
      });
      setChosenIndex(index);
      setResults((previous) => [
        ...previous,
        { id: current.id, tones, correct: result.correct },
      ]);

      const picked = result.chosen?.tones ?? tones;
      const expected = result.expected?.tones ?? tones;

      if (result.correct) {
        setAnnouncement(
          `Correct. ${current.prompt.hanzi}, ${current.prompt.pinyin}, ${patternLabel(
            expected,
          )}. Press Enter to continue.`,
        );
      } else {
        setAnnouncement(
          `Not quite. You chose ${patternLabel(picked)}. The prompt was ${patternLabel(
            expected,
          )}, ${current.prompt.hanzi}, ${current.prompt.pinyin}. ${describeMiss(
            expected,
            picked,
          )} Press Enter to continue.`,
        );
      }
    },
    [band, chosenIndex, current],
  );

  const advance = useCallback(() => {
    if (chosenIndex === null || phase !== "drill") return;

    if (trialIndex >= currentTrials.length - 1) {
      setPhase("summary");
      setAnnouncement("Drill complete. Your accuracy by tone pattern is below.");
      return;
    }

    setTrialIndex((value) => value + 1);
    setChosenIndex(null);
    setAnnouncement("");
  }, [chosenIndex, currentTrials.length, phase, trialIndex]);

  // Speak each new trial once. Answering does not re-trigger it.
  const currentId = current?.id ?? null;
  useEffect(() => {
    if (phase !== "drill" || !current) return;
    speakPrompt(current, trialIndex);
    // `current` and `speakPrompt` are stable for a given trial; depending on
    // the id keeps this to once per trial rather than once per render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentId, phase, trialIndex]);

  const handlersRef = useRef({
    replay,
    advance,
    choose,
    answered,
    optionCount: current?.options.length ?? 0,
  });
  handlersRef.current = {
    replay,
    advance,
    choose,
    answered,
    optionCount: current?.options.length ?? 0,
  };

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;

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

  /*
   * Answering disables the option that was pressed, so focus would fall to
   * <body>; Space and Enter are caught globally, but a screen reader still
   * needs a position. Follow the trial: the way on, then the next trial's
   * first option, then the summary.
   */
  const firstOptionRef = useRef<HTMLButtonElement | null>(null);
  const nextRef = useRef<HTMLButtonElement | null>(null);
  const summaryRef = useRef<HTMLHeadingElement | null>(null);
  const startedRef = useRef(false);

  useEffect(() => {
    if (!startedRef.current) {
      startedRef.current = true;
      return;
    }
    if (answered) nextRef.current?.focus({ preventScroll: true });
    else firstOptionRef.current?.focus({ preventScroll: true });
  }, [answered, trialIndex]);

  useEffect(() => {
    if (phase === "summary") summaryRef.current?.focus();
  }, [phase]);

  const loadTrials = useCallback(
    async (nextSeed: number, nextMode: ContrastSize) => {
      setLoading(true);
      setError(null);

      try {
        const params = new URLSearchParams({
          count: String(count),
          seed: String(nextSeed),
          syllables: String(nextMode),
        });
        if (band !== undefined) params.set("band", String(band));
        if (focus.length > 0) params.set("focus", focus.join(","));

        const response = await fetch(`/api/drills/tone?${params.toString()}`, {
          cache: "no-store",
        });
        if (!response.ok) {
          throw new Error(`Could not load a new drill (HTTP ${response.status}).`);
        }

        const payload = (await response.json()) as { trials?: TonePairTrial[] };
        if (!Array.isArray(payload.trials)) {
          throw new Error("The drill response was malformed.");
        }
        if (!mountedRef.current) return;

        setSeed(nextSeed);
        setMode(nextMode);
        setCurrentTrials(payload.trials);
        setTrialIndex(0);
        setChosenIndex(null);
        setResults([]);
        setPhase("drill");
        setAnnouncement("");
        setFailedLoad(null);
      } catch (caught) {
        if (!mountedRef.current) return;
        // The drill already on screen is not replaced by a failed request.
        setFailedLoad({ seed: nextSeed, mode: nextMode });
        setError(describeFailure("tone-set", caught));
      } finally {
        if (mountedRef.current) setLoading(false);
      }
    },
    [band, count, focus],
  );

  const retryLoad = useCallback(() => {
    if (!failedLoad) return;
    void loadTrials(failedLoad.seed, failedLoad.mode);
  }, [failedLoad, loadTrials]);

  const drillAgain = useCallback(() => {
    void loadTrials(seed + 1, mode);
  }, [loadTrials, mode, seed]);

  const changeMode = useCallback(
    (next: ContrastSize) => {
      if (next === mode || loading) return;
      void loadTrials(seed + 1, next);
    },
    [loadTrials, loading, mode, seed],
  );

  const summaryRows = useMemo(() => {
    const groups = new Map<string, { label: string; correct: number; total: number }>();
    for (const result of results) {
      const key = result.tones.join("-");
      const row = groups.get(key) ?? {
        label: patternLabel(result.tones),
        correct: 0,
        total: 0,
      };
      row.total += 1;
      if (result.correct) row.correct += 1;
      groups.set(key, row);
    }
    return [...groups.entries()].sort((a, b) => a[1].label.localeCompare(b[1].label));
  }, [results]);

  const modeToggle = (
    <div className="flex items-center gap-1.5" role="group" aria-label="Contrast size">
      {([1, 2] as const).map((value) => (
        <button
          key={value}
          type="button"
          onClick={() => changeMode(value)}
          aria-pressed={mode === value}
          disabled={loading}
          className={cn(
            "rounded-chip border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-60",
            mode === value
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border hover:bg-secondary",
          )}
        >
          {value === 1 ? "One syllable" : "Two syllables"}
        </button>
      ))}
    </div>
  );

  if (!current && phase !== "summary") {
    return (
      <div className="space-y-3">
        <div aria-live="polite" className="sr-only">
          {announcement}
        </div>
        <div className="rounded-chip border border-border bg-card p-5">
          <p className="text-sm text-foreground">
            No tone pairs are available for this band yet.
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {mode === 1
              ? "The corpus has fewer than two tones for every syllable in the selected band."
              : "The corpus has fewer than two tone patterns for the two-syllable words in the selected band."}{" "}
            Try another band or another contrast size.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {modeToggle}
            <a
              href="/drills/tone?band=1"
              className="inline-flex rounded-chip border border-border bg-background px-3 py-2 text-sm font-medium hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Try HSK 1
            </a>
          </div>
        </div>
        {error ? (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-2 text-sm text-destructive"
          >
            <p>{error}</p>
            <button
              type="button"
              onClick={retryLoad}
              className="inline-flex rounded-chip border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Try again
            </button>
          </div>
        ) : null}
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
          aria-labelledby="tone-summary-heading"
          className="rounded-chip border border-border bg-card p-5"
        >
          <h2
            id="tone-summary-heading"
            ref={summaryRef}
            tabIndex={-1}
            className="text-xl font-semibold outline-none"
          >
            Drill complete
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {correctCount} of {results.length} correct ({overall}%).{" "}
            {mode === 1 ? "One-syllable contrasts." : "Two-syllable tone sequences."}
          </p>

          <ul className="mt-4 divide-y divide-border">
            {summaryRows.map(([key, row]) => (
              <li
                key={key}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
              >
                <span className="font-medium capitalize">{row.label}</span>
                <span className="tabular-nums text-muted-foreground">
                  {row.correct} / {row.total} ({percent(row.correct, row.total)}%)
                </span>
              </li>
            ))}
          </ul>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={drillAgain}
              disabled={loading}
              className="inline-flex rounded-chip bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              {loading ? "Loading new drill..." : "Drill again"}
            </button>
            {modeToggle}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            A new seed reshuffles the trials; switching contrast size also draws a new set.
          </p>
        </section>

        {error ? (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-2 text-sm text-destructive"
          >
            <p>{error}</p>
            <button
              type="button"
              onClick={retryLoad}
              className="inline-flex rounded-chip border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Try again
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  if (!current) return null;

  return (
    <div className="space-y-4">
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>

      {voiceState === "missing" && !hasRecording ? (
        <p role="status" className="text-xs text-warning">
          No Mandarin voice is installed, and this prompt has no recording. Install a
          Mandarin system voice to hear it; nothing here is silently replaced.
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-medium tabular-nums">
          Trial {trialIndex + 1} of {total}
        </span>
        <span className="flex flex-wrap items-center gap-2">
          {modeToggle}
          <span className="tabular-nums text-muted-foreground">{correctCount} correct</span>
        </span>
      </div>

      <div
        className="h-1 w-full overflow-hidden rounded-full bg-secondary"
        role="progressbar"
        aria-label="Drill progress"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={trialIndex}
      >
        <div
          className="h-full rounded-full bg-primary transition-[width]"
          style={{ width: `${percent(trialIndex, total)}%` }}
        />
      </div>

      <section
        aria-label="Prompt"
        className="rounded-chip border border-border bg-card p-5 text-center"
      >
        <p className="text-sm text-muted-foreground">
          {isSequence
            ? "Listen, then choose the word whose tone pattern you heard."
            : "Listen, then choose the character you heard."}
        </p>
        <button
          type="button"
          onClick={replay}
          className="mt-3 inline-flex rounded-chip bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          Play prompt
        </button>
        <p className="mt-2 text-xs text-muted-foreground">
          {recording
            ? `Recorded voice: ${recording.talkerLabel}. Space replays it. Keys 1 to 4 choose an option.`
            : "Space replays the audio. Keys 1 to 4 choose an option."}
        </p>
      </section>
      <FeedbackFlag
        surface="drill"
        surfaceDetail={`tones · ${isSequence ? "sequence" : "pair"}`}
        exerciseId={current.id}
        prompt={`${current.prompt.hanzi}\n${current.prompt.pinyin}\n${current.prompt.gloss}\n${current.prompt.tones.join("-")}`}
        answer={
          chosenIndex === null
            ? ""
            : `${current.options[chosenIndex]?.hanzi ?? ""} ${current.options[chosenIndex]?.pinyin ?? ""}`
        }
        expected={`${current.options[current.correctIndex]?.hanzi ?? ""} ${current.options[current.correctIndex]?.pinyin ?? ""}`}
        label="Flag this trial"
      />

      <div
        role="group"
        aria-label={isSequence ? "Choose the word you heard" : "Choose the character you heard"}
        className="grid grid-cols-2 gap-2 sm:grid-cols-4"
      >
        {current.options.map((option, index) => {
          const isCorrectOption = index === current.correctIndex;
          const isWrongChoice =
            answered && index === chosenIndex && !isCorrectOption;

          return (
            <button
              key={`${option.hanzi}-${option.tones.join("-")}`}
              type="button"
              ref={index === 0 ? firstOptionRef : undefined}
              onClick={() => choose(index)}
              disabled={answered}
              aria-pressed={chosenIndex === index}
              aria-label={`Option ${index + 1}: ${option.hanzi}, ${patternLabel(
                option.tones,
              )}${answered ? `, ${option.pinyin}` : ""}`}
              className={cn(
                "flex min-h-[6rem] flex-col items-center justify-center rounded-chip border px-2 py-3 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                !answered &&
                  "border-border bg-background hover:border-primary/60 hover:bg-secondary",
                answered &&
                  isCorrectOption &&
                  "border-success bg-success/10 text-success",
                isWrongChoice && "border-destructive bg-destructive/10 text-destructive",
                answered &&
                  !isCorrectOption &&
                  !isWrongChoice &&
                  "border-border bg-background opacity-60",
              )}
            >
              <span lang="zh-CN" className="text-3xl leading-none">
                {option.hanzi}
              </span>
              {answered ? (
                <span className="mt-2 block text-xs text-muted-foreground">
                  {option.pinyin} · {patternLabel(option.tones)}
                </span>
              ) : (
                <span className="mt-2 block text-xs tabular-nums text-muted-foreground">
                  {index + 1}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {score ? (
        <section
          className={cn(
            "rounded-chip border p-4",
            score.correct
              ? "border-success bg-success/10"
              : "border-destructive bg-destructive/10",
          )}
        >
          <p
            className={cn(
              "font-medium",
              score.correct
                ? "text-success"
                : "text-destructive",
            )}
          >
            {score.correct ? "Correct" : "Not quite"}
          </p>

          {score.correct ? (
            <>
              <p className="mt-1 text-sm">
                <span lang="zh-CN" className="text-lg font-semibold">
                  {current.prompt.hanzi}
                </span>{" "}
                <span>{current.prompt.pinyin}</span>{" "}
                <span className="text-muted-foreground">
                  · {patternLabel(expectedTones)}
                </span>
              </p>
              {current.prompt.gloss ? (
                <p className="mt-1 text-sm text-muted-foreground">
                  {current.prompt.gloss}
                </p>
              ) : null}
              <div className="mt-3 max-w-md">
                <TonePattern
                  tones={expectedTones}
                  height={expectedTones.length > 1 ? 88 : 96}
                  active
                />
              </div>
            </>
          ) : (
            <>
              <p className="mt-1 text-sm">
                You chose{" "}
                <span className="font-medium">{patternLabel(chosenTones)}</span>{" "}
                {score.chosen ? (
                  <span lang="zh-CN" className="text-lg font-semibold">
                    {score.chosen.hanzi}
                  </span>
                ) : null}
                . The prompt was{" "}
                <span className="font-medium">{patternLabel(expectedTones)}</span>{" "}
                <span lang="zh-CN" className="text-lg font-semibold">
                  {current.prompt.hanzi}
                </span>{" "}
                <span>{current.prompt.pinyin}</span>.
              </p>
              {current.prompt.gloss ? (
                <p className="mt-1 text-sm text-muted-foreground">
                  {current.prompt.gloss}
                </p>
              ) : null}
              <p className="mt-2 text-sm">{describeMiss(expectedTones, chosenTones)}</p>
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="text-xs text-muted-foreground">Your pick</p>
                  <TonePattern tones={chosenTones} height={80} />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Prompt</p>
                  <TonePattern tones={expectedTones} height={80} active />
                </div>
              </div>
            </>
          )}

          <p className="mt-3 text-xs text-muted-foreground">
            Press Enter to continue.
          </p>
        </section>
      ) : (
        <p className="text-sm text-muted-foreground">
          {isSequence
            ? "Choose the word whose tone pattern matches the audio."
            : "Choose the character whose tone matches the audio."}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          ref={nextRef}
          onClick={advance}
          disabled={!answered}
          className="inline-flex rounded-chip border border-border bg-background px-3 py-2 text-sm font-medium hover:bg-secondary disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          {trialIndex >= total - 1 ? "See summary" : "Next trial"}
        </button>
        <button
          type="button"
          onClick={replay}
          className="inline-flex rounded-chip border border-border bg-background px-3 py-2 text-sm font-medium hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          Replay audio
        </button>
      </div>

      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-2 text-sm text-destructive"
        >
          <p>{error}</p>
          <button
            type="button"
            onClick={retryLoad}
            className="inline-flex rounded-chip border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            Try again
          </button>
        </div>
      ) : null}
    </div>
  );
}
