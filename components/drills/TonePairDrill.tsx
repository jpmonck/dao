"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { ToneContour } from "@/components/audio/ToneContour";
import {
  describeConfusion,
  scoreAnswer,
  toneName,
  type TonePairTrial,
} from "@/lib/drills/minimal-pairs";
import { cn } from "@/lib/utils";

type VoiceState = "pending" | "ready" | "missing";

export interface TonePairDrillProps {
  trials: TonePairTrial[];
  /** Used only to request a fresh set from the API. */
  band?: number;
  count?: number;
  initialSeed?: number;
}

interface TrialResult {
  id: string;
  tone: number;
  correct: boolean;
}

const OPTION_RATES = [0.82, 0.9, 0.98];

function percent(correct: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((correct / total) * 100);
}

export function TonePairDrill({
  trials,
  band,
  count = 10,
  initialSeed = 1,
}: TonePairDrillProps) {
  const [currentTrials, setCurrentTrials] = useState<TonePairTrial[]>(trials);
  const [trialIndex, setTrialIndex] = useState(0);
  const [chosenIndex, setChosenIndex] = useState<number | null>(null);
  const [results, setResults] = useState<TrialResult[]>([]);
  const [phase, setPhase] = useState<"drill" | "summary">("drill");
  const [seed, setSeed] = useState(initialSeed);
  const [announcement, setAnnouncement] = useState("");
  const [voiceState, setVoiceState] = useState<VoiceState>("pending");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const voiceStateRef = useRef<VoiceState>("pending");
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const mountedRef = useRef(true);

  const current = currentTrials[trialIndex] ?? null;
  const total = currentTrials.length;
  const answered = chosenIndex !== null;
  const score = current && answered ? scoreAnswer(current, chosenIndex) : null;
  const promptTone = current?.prompt.tones[0] ?? 0;
  const chosenTone = score?.chosen?.tones[0] ?? 0;
  const expectedTone = score?.expected?.tones[0] ?? promptTone;
  const correctCount = results.filter((result) => result.correct).length;

  // A new server render (for example, a band link) replaces the set.
  useEffect(() => {
    setCurrentTrials(trials);
    setTrialIndex(0);
    setChosenIndex(null);
    setResults([]);
    setSeed(initialSeed);
    setPhase("drill");
    setAnnouncement("");
    setError(null);
  }, [initialSeed, trials]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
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
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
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
      const tone = current.prompt.tones[0] ?? 0;
      setChosenIndex(index);
      setResults((previous) => [
        ...previous,
        { id: current.id, tone, correct: result.correct },
      ]);

      const pickedTone = result.chosen?.tones[0] ?? tone;
      const rightTone = result.expected?.tones[0] ?? tone;

      if (result.correct) {
        setAnnouncement(
          `Correct. ${current.prompt.hanzi}, ${current.prompt.pinyin}, ${toneName(rightTone)}. Press Enter to continue.`,
        );
      } else {
        setAnnouncement(
          `Not quite. You chose ${toneName(pickedTone)}. The prompt was ${toneName(
            rightTone,
          )}, ${current.prompt.hanzi}, ${current.prompt.pinyin}. ${describeConfusion([
            pickedTone,
            rightTone,
          ])} Press Enter to continue.`,
        );
      }
    },
    [chosenIndex, current],
  );

  const advance = useCallback(() => {
    if (chosenIndex === null || phase !== "drill") return;

    if (trialIndex >= currentTrials.length - 1) {
      setPhase("summary");
      setAnnouncement("Drill complete. Your per-tone accuracy is below.");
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

  const drillAgain = useCallback(async () => {
    const nextSeed = seed + 1;
    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams({
        count: String(count),
        seed: String(nextSeed),
      });
      if (band !== undefined) params.set("band", String(band));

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
      setCurrentTrials(payload.trials);
      setTrialIndex(0);
      setChosenIndex(null);
      setResults([]);
      setPhase("drill");
      setAnnouncement("");
    } catch (caught) {
      if (!mountedRef.current) return;
      setError(
        caught instanceof Error ? caught.message : "Could not load a new drill.",
      );
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [band, count, seed]);

  const toneRows = useMemo(() => {
    const byTone = new Map<number, { correct: number; total: number }>();
    for (const result of results) {
      const row = byTone.get(result.tone) ?? { correct: 0, total: 0 };
      row.total += 1;
      if (result.correct) row.correct += 1;
      byTone.set(result.tone, row);
    }
    return [...byTone.entries()].sort((a, b) => a[0] - b[0]);
  }, [results]);

  if (!current && phase !== "summary") {
    return (
      <div className="space-y-3">
        <div aria-live="polite" className="sr-only">
          {announcement}
        </div>
        <div className="rounded-lg border border-border bg-card p-5">
          <p className="text-sm text-foreground">
            No tone pairs are available for this band yet.
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            The corpus has fewer than two tones for every syllable in the
            selected band. Try another band.
          </p>
          <a
            href="/drills/tone?band=1"
            className="mt-3 inline-flex rounded-md border border-border bg-background px-3 py-2 text-sm font-medium hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            Try HSK 1
          </a>
        </div>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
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
          className="rounded-lg border border-border bg-card p-5"
        >
          <h2 id="tone-summary-heading" className="text-xl font-semibold">
            Drill complete
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {correctCount} of {results.length} correct ({overall}%).
          </p>

          <ul className="mt-4 divide-y divide-border">
            {toneRows.map(([tone, row]) => (
              <li
                key={tone}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
              >
                <span className="font-medium capitalize">{toneName(tone)}</span>
                <span className="tabular-nums text-muted-foreground">
                  {row.correct} / {row.total} ({percent(row.correct, row.total)}%)
                </span>
              </li>
            ))}
          </ul>

          <button
            type="button"
            onClick={() => void drillAgain()}
            disabled={loading}
            className="mt-5 inline-flex rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            {loading ? "Loading new drill..." : "Drill again"}
          </button>
          <p className="mt-2 text-xs text-muted-foreground">
            A new seed reshuffles the trials.
          </p>
        </section>

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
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

      {voiceState === "missing" ? (
        <p role="status" className="text-xs text-amber-700 dark:text-amber-400">
          No Mandarin voice is installed. Install a Mandarin system voice to
          hear the prompt; this drill cannot play audio until then.
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-medium tabular-nums">
          Trial {trialIndex + 1} of {total}
        </span>
        <span className="tabular-nums text-muted-foreground">
          {correctCount} correct
        </span>
      </div>

      <div
        className="h-1 w-full overflow-hidden rounded-full bg-secondary dark:bg-slate-800"
        role="progressbar"
        aria-label="Drill progress"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={trialIndex}
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-200"
          style={{ width: `${percent(trialIndex, total)}%` }}
        />
      </div>

      <section
        aria-label="Prompt"
        className="rounded-lg border border-border bg-card p-5 text-center"
      >
        <p className="text-sm text-muted-foreground">
          Listen, then choose the character you heard.
        </p>
        <button
          type="button"
          onClick={replay}
          className="mt-3 inline-flex rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          Play prompt
        </button>
        <p className="mt-2 text-xs text-muted-foreground">
          Space replays the audio. Keys 1 to 4 choose an option.
        </p>
      </section>

      <div
        role="group"
        aria-label="Choose the character you heard"
        className="grid grid-cols-2 gap-2 sm:grid-cols-4"
      >
        {current.options.map((option, index) => {
          const isCorrectOption = index === current.correctIndex;
          const isWrongChoice =
            answered && index === chosenIndex && !isCorrectOption;
          const tone = option.tones[0] ?? 0;

          return (
            <button
              key={`${option.hanzi}-${option.tones.join("-")}`}
              type="button"
              onClick={() => choose(index)}
              disabled={answered}
              aria-pressed={chosenIndex === index}
              aria-label={`Option ${index + 1}: ${option.hanzi}, ${toneName(
                tone,
              )}${answered ? `, ${option.pinyin}` : ""}`}
              className={cn(
                "flex min-h-[6rem] flex-col items-center justify-center rounded-lg border px-2 py-3 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                !answered &&
                  "border-border bg-background hover:border-primary/60 hover:bg-secondary",
                answered &&
                  isCorrectOption &&
                  "border-emerald-600 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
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
                  {option.pinyin} · {toneName(tone)}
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
            "rounded-lg border p-4",
            score.correct
              ? "border-emerald-600 bg-emerald-500/10"
              : "border-destructive bg-destructive/10",
          )}
        >
          <p
            className={cn(
              "font-medium",
              score.correct
                ? "text-emerald-800 dark:text-emerald-300"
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
                  · {toneName(expectedTone)}
                </span>
              </p>
              {current.prompt.gloss ? (
                <p className="mt-1 text-sm text-muted-foreground">
                  {current.prompt.gloss}
                </p>
              ) : null}
              <div className="mt-3 max-w-md">
                <ToneContour
                  tone={expectedTone}
                  label={current.prompt.pinyin}
                  active
                  height={96}
                />
              </div>
            </>
          ) : (
            <>
              <p className="mt-1 text-sm">
                You chose{" "}
                <span className="font-medium">{toneName(chosenTone)}</span>{" "}
                {score.chosen ? (
                  <span lang="zh-CN" className="text-lg font-semibold">
                    {score.chosen.hanzi}
                  </span>
                ) : null}
                . The prompt was{" "}
                <span className="font-medium">{toneName(expectedTone)}</span>{" "}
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
              <p className="mt-2 text-sm">
                {describeConfusion([chosenTone, expectedTone])}
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div>
                  <p className="text-xs text-muted-foreground">Your pick</p>
                  <ToneContour
                    tone={chosenTone}
                    label={score.chosen?.pinyin}
                    height={88}
                  />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Prompt</p>
                  <ToneContour
                    tone={expectedTone}
                    label={current.prompt.pinyin}
                    active
                    height={88}
                  />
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
          Choose the character whose tone matches the audio.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={advance}
          disabled={!answered}
          className="inline-flex rounded-md border border-border bg-background px-3 py-2 text-sm font-medium hover:bg-secondary disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          {trialIndex >= total - 1 ? "See summary" : "Next trial"}
        </button>
        <button
          type="button"
          onClick={replay}
          className="inline-flex rounded-md border border-border bg-background px-3 py-2 text-sm font-medium hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          Replay audio
        </button>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
