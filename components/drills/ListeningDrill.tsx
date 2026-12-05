"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Volume2 } from "lucide-react";

import {
  gradeListening,
  type ListeningItem,
  type ListeningKind,
} from "@/lib/drills/listening-grade";
import { FeedbackFlag } from "@/components/feedback/FeedbackFlag";
import { recordPracticeAttempt } from "@/lib/drills/local-log";
import { describeFailure } from "@/lib/net/transport";
import { cn } from "@/lib/utils";

type VoiceState = "pending" | "ready" | "missing";

export interface ListeningDrillProps {
  items: ListeningItem[];
  band: number;
  kind: ListeningKind;
  count?: number;
  initialSeed?: number;
}

const BUTTON =
  "inline-flex items-center justify-center rounded-chip border border-border bg-background px-3 py-2 text-sm font-medium transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-50";
const PRIMARY =
  "inline-flex items-center justify-center rounded-chip bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-60";

const KIND_LABEL: Record<ListeningKind, string> = {
  audio: "Hear it, choose the meaning",
  meaning: "Read the meaning, choose the Chinese",
};

function percent(correct: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((correct / total) * 100);
}

/**
 * Listening drill over authored dialogue lines.
 *
 * The audio direction is the important one: connected speech, one play, four
 * meanings. The meaning direction is the production-side mirror and also lets
 * a learner without a Mandarin voice still practise, because the Chinese
 * options are visible.
 */
export function ListeningDrill({
  items,
  band,
  kind,
  count = 8,
  initialSeed = 1,
}: ListeningDrillProps) {
  const [currentItems, setCurrentItems] = useState<ListeningItem[]>(items);
  const [itemIndex, setItemIndex] = useState(0);
  const [chosenIndex, setChosenIndex] = useState<number | null>(null);
  const [results, setResults] = useState<boolean[]>([]);
  const [phase, setPhase] = useState<"drill" | "summary">("drill");
  const [seed, setSeed] = useState(initialSeed);
  const [mode, setMode] = useState<ListeningKind>(kind);
  const [announcement, setAnnouncement] = useState("");
  const [rate, setRate] = useState(0.9);
  const [voiceState, setVoiceState] = useState<VoiceState>("pending");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedLoad, setFailedLoad] = useState<{ seed: number; mode: ListeningKind } | null>(null);

  const voiceRef = useRef<SpeechSynthesisVoice | null>(null);
  const voiceStateRef = useRef<VoiceState>("pending");
  const rateRef = useRef(0.9);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mountedRef = useRef(true);
  /*
   * Answering disables every option, and a disabled button cannot hold focus.
   * Without these three, each answer drops the keyboard back to <body>: the
   * learner has to tab through the nav to reach "Next item", once per item.
   * Focus follows the work — the next item's first option, the way on, the end.
   */
  const firstOptionRef = useRef<HTMLButtonElement | null>(null);
  const nextRef = useRef<HTMLButtonElement | null>(null);
  const summaryRef = useRef<HTMLHeadingElement | null>(null);

  const current = currentItems[itemIndex] ?? null;
  const total = currentItems.length;
  const answered = chosenIndex !== null;
  const correctCount = results.filter(Boolean).length;
  const recordedCount = currentItems.filter((item) => item.audio).length;
  /**
   * Whether the "these are our own recordings" line is true of the whole set.
   *
   * `recordedCount > 0` is not enough: one synthesised line inside a set the
   * copy calls recorded is the kind of small lie that costs trust when a
   * learner notices the voice changed. Every band currently measures 100%
   * recorded, so this is a guard rather than a fix.
   */
  const allRecorded = total > 0 && recordedCount === total;
  const isCorrect = current && answered ? gradeListening(current, chosenIndex) : false;

  useEffect(() => {
    if (answered) nextRef.current?.focus({ preventScroll: true });
    else if (itemIndex > 0) firstOptionRef.current?.focus({ preventScroll: true });
  }, [answered, itemIndex]);

  useEffect(() => {
    if (phase === "summary") summaryRef.current?.focus();
  }, [phase]);

  useEffect(() => {
    rateRef.current = rate;
    if (audioRef.current) audioRef.current.playbackRate = rate;
  }, [rate]);

  // A clip outliving its question would play over the next one.
  useEffect(() => {
    return () => {
      audioRef.current?.pause();
    };
  }, []);

  useEffect(() => {
    setCurrentItems(items);
    setItemIndex(0);
    setChosenIndex(null);
    setResults([]);
    setSeed(initialSeed);
    setMode(kind);
    setPhase("drill");
    setAnnouncement("");
    setError(null);
    setFailedLoad(null);
  }, [initialSeed, items, kind]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      voiceStateRef.current = "missing";
      setVoiceState("missing");
      return;
    }
    const synth = window.speechSynthesis;
    const pick = () => {
      const mandarin = synth
        .getVoices()
        .filter((voice) => voice.lang.toLowerCase().startsWith("zh"));
      voiceRef.current = mandarin[0] ?? null;
      const next: VoiceState =
        mandarin.length > 0 ? "ready" : synth.getVoices().length > 0 ? "missing" : "pending";
      voiceStateRef.current = next;
      setVoiceState(next);
    };
    pick();
    synth.addEventListener?.("voiceschanged", pick);
    return () => {
      synth.removeEventListener?.("voiceschanged", pick);
      synth.cancel();
    };
  }, []);

  /** Browser synthesis for arbitrary text: option previews, and the fallback. */
  const sayViaSynth = useCallback((text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (typeof SpeechSynthesisUtterance === "undefined") return;
    if (voiceStateRef.current === "missing") return;
    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "zh-CN";
    utterance.rate = rateRef.current;
    if (voiceRef.current) utterance.voice = voiceRef.current;
    synth.speak(utterance);
  }, []);

  const speak = useCallback((item: ListeningItem) => {
    // The recorded line first. Browser synthesis is a fallback for a checkout
    // without generated audio, not the product: it plays whatever Mandarin
    // voice the operating system has, so two learners doing the same set are
    // not doing the same test.
    if (item.audio) {
      if (typeof window === "undefined") return;
      audioRef.current?.pause();
      const element = new Audio(item.audio);
      element.playbackRate = rateRef.current;
      audioRef.current = element;
      void element.play().catch(() => {
        // Autoplay refusal is not an error the learner can act on; the replay
        // button is right there.
      });
      return;
    }
    sayViaSynth(item.hanzi);
  }, [sayViaSynth]);

  const replay = useCallback(() => {
    if (!current) return;
    if (current.kind === "audio") speak(current);
  }, [current, speak]);

  // Play the line as it appears. Answering never re-triggers audio.
  const currentId = current?.id ?? null;
  useEffect(() => {
    if (phase !== "drill" || !current) return;
    if (current.kind !== "audio") return;
    speak(current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentId, phase]);

  const choose = useCallback(
    (index: number) => {
      if (!current || chosenIndex !== null) return;
      const correct = gradeListening(current, index);
      recordPracticeAttempt({
        at: new Date().toISOString(),
        kind: "listening",
        band,
        correct,
        // Only the audio direction has a clip. Logging the source keeps a pass
        // on the operating system's voice from being read as a pass on the
        // course's recordings.
        ...(current.kind === "audio"
          ? { audio: (current.audio ? "recorded" : "synth") as "recorded" | "synth" }
          : {}),
      });
      setChosenIndex(index);
      setResults((previous) => [...previous, correct]);
      setAnnouncement(
        correct
          ? `Correct. ${current.hanzi}, ${current.pinyin}. ${current.en} Press Enter to continue.`
          : `Not quite. The line was ${current.hanzi}, ${current.pinyin}. ${current.en} Press Enter to continue.`,
      );
    },
    [band, chosenIndex, current],
  );

  const advance = useCallback(() => {
    if (chosenIndex === null || phase !== "drill") return;
    if (itemIndex >= currentItems.length - 1) {
      setPhase("summary");
      setAnnouncement("Listening set complete.");
      return;
    }
    setItemIndex((value) => value + 1);
    setChosenIndex(null);
    setAnnouncement("");
  }, [chosenIndex, currentItems.length, itemIndex, phase]);

  const handlersRef = useRef({ replay, choose, advance, answered, optionCount: 0 });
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

  const load = useCallback(
    async (nextSeed: number, nextMode: ListeningKind) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          band: String(band),
          count: String(count),
          seed: String(nextSeed),
          kind: nextMode,
        });
        const response = await fetch(`/api/drills/listening?${params.toString()}`, {
          cache: "no-store",
        });
        if (!response.ok) {
          throw new Error(`Could not load a new set (HTTP ${response.status}).`);
        }
        const payload = (await response.json()) as { items?: ListeningItem[] };
        if (!Array.isArray(payload.items)) throw new Error("The drill response was malformed.");
        if (!mountedRef.current) return;

        setSeed(nextSeed);
        setMode(nextMode);
        setCurrentItems(payload.items);
        setItemIndex(0);
        setChosenIndex(null);
        setResults([]);
        setPhase("drill");
        setAnnouncement("");
        setFailedLoad(null);
      } catch (caught) {
        if (!mountedRef.current) return;
        // The set already on screen stays usable; this failure is only about
        // the replacement, so the sentence says so and offers the retry.
        setFailedLoad({ seed: nextSeed, mode: nextMode });
        setError(describeFailure("listening-set", caught));
      } finally {
        if (mountedRef.current) setLoading(false);
      }
    },
    [band, count],
  );

  const retryLoad = useCallback(() => {
    if (!failedLoad) return;
    void load(failedLoad.seed, failedLoad.mode);
  }, [failedLoad, load]);

  const modeToggle = useMemo(
    () => (
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Drill direction">
        {(["audio", "meaning"] as const).map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => {
              if (value === mode || loading) return;
              void load(seed + 1, value);
            }}
            aria-pressed={mode === value}
            disabled={loading}
            className={cn(
              "rounded-chip border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-60",
              mode === value
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border hover:bg-secondary",
            )}
          >
            {value === "audio" ? "Audio → meaning" : "Meaning → Chinese"}
          </button>
        ))}
      </div>
    ),
    [load, loading, mode, seed],
  );

  if (currentItems.length === 0) {
    return (
      <div className="rounded-chip border border-border bg-card p-5">
        <p className="text-sm">No listening items are available for this band yet.</p>
        <p className="mt-1 text-sm text-muted-foreground">
          A listening set needs at least three authored dialogue lines in the band.
        </p>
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
        <section className="rounded-chip border border-border bg-card p-5">
          <h2 ref={summaryRef} tabIndex={-1} className="text-xl font-semibold outline-none">
            Set complete
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {correctCount} of {results.length} correct ({overall}%). {KIND_LABEL[mode]}.
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            {overall >= 80
              ? "This band is comfortable by ear. Move up a band or switch to the other direction."
              : "Replay the set before moving on; the same lines will come back in the course."}
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => void load(seed + 1, mode)} disabled={loading} className={PRIMARY}>
              {loading ? "Loading new set..." : "New set"}
            </button>
            {modeToggle}
          </div>
        </section>
        {error ? (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-2 text-sm text-destructive"
          >
            <p>{error}</p>
            <button type="button" onClick={retryLoad} className={BUTTON}>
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

      {voiceState === "missing" && mode === "audio" && !recordedCount ? (
        <p role="status" className="text-xs text-warning">
          No Mandarin voice is installed. Install one to hear the line, or switch to
          meaning → Chinese, which needs no audio.
        </p>
      ) : null}

      {allRecorded ? (
        <p className="text-xs text-muted-foreground">
          These lines are the course&apos;s own recordings, not the voice built into
          your browser.
        </p>
      ) : recordedCount > 0 ? (
        <p className="text-xs text-muted-foreground">
          {recordedCount} of {total} lines in this set are the course&apos;s own
          recordings. The rest have no clip in this build and are read by your
          browser&apos;s Mandarin voice.
        </p>
      ) : (
        <p role="status" className="text-xs text-warning">
          The recorded dialogue audio is not present in this build, so lines are read
          by browser speech synthesis instead. That is a fallback, and it is logged
          as one.
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-medium tabular-nums">
          Item {itemIndex + 1} of {total}
        </span>
        <span className="flex flex-wrap items-center gap-2">
          {modeToggle}
          <span className="tabular-nums text-muted-foreground">{correctCount} correct</span>
        </span>
      </div>

      <div
        className="h-1 w-full overflow-hidden rounded-full bg-secondary"
        role="progressbar"
        aria-label="Set progress"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={itemIndex}
      >
        <div
          className="h-full rounded-full bg-primary transition-[width]"
          style={{ width: `${percent(itemIndex, total)}%` }}
        />
      </div>

      <section aria-label="Prompt" className="rounded-chip border border-border bg-card p-5 text-center">
        <p className="text-xs font-semibold uppercase tracking-wide text-primary">
          {KIND_LABEL[mode]}
        </p>
        {current.kind === "audio" ? (
          <>
            <p className="mt-2 text-sm text-muted-foreground">
              One line from a real dialogue. Choose what it means.
            </p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <button type="button" onClick={replay} className={PRIMARY}>
                Play line
              </button>
              <div className="flex items-center gap-1" role="group" aria-label="Playback speed">
                {[0.7, 0.85, 1].map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => {
                      setRate(value);
                      rateRef.current = value;
                      speak(current);
                    }}
                    aria-pressed={rate === value}
                    className={cn(
                      "rounded-chip border px-2 py-1 text-xs font-medium tabular-nums transition-colors",
                      rate === value
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border hover:bg-secondary",
                    )}
                  >
                    {value}×
                  </button>
                ))}
              </div>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Space replays. Keys 1 to 4 choose. Enter continues.
            </p>
          </>
        ) : (
          <p className="mt-2 text-lg leading-relaxed">{current.en}</p>
        )}
      </section>
      <FeedbackFlag
        surface="drill"
        surfaceDetail={`listening · ${mode}`}
        unitId={current.unitId}
        exerciseId={current.id}
        prompt={
          current.kind === "meaning"
            ? `${current.en}\n${current.pinyin}`
            : `${current.hanzi}\n${current.pinyin}\n${current.en}`
        }
        answer={chosenIndex === null ? "" : (current.options[chosenIndex] ?? "")}
        expected={current.options[current.answerIndex] ?? ""}
        label="Flag this item"
      />

      <div role="group" aria-label="Choose an answer" className="grid gap-2">
        {current.options.map((option, index) => {
          const isAnswer = index === current.answerIndex;
          const isWrongChoice = answered && index === chosenIndex && !isAnswer;
          return (
            <div key={`${option}-${index}`} className="flex items-stretch gap-2">
              <button
                type="button"
                ref={index === 0 ? firstOptionRef : undefined}
                onClick={() => choose(index)}
                disabled={answered}
                aria-pressed={chosenIndex === index}
                lang={current.kind === "meaning" ? "zh-CN" : undefined}
                className={cn(
                  "flex-1 rounded-chip border px-3 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                  !answered && "border-border bg-background hover:border-primary/60 hover:bg-secondary",
                  answered && isAnswer && "border-success bg-success/10",
                  isWrongChoice && "border-destructive bg-destructive/10",
                  answered && !isAnswer && !isWrongChoice && "border-border bg-background opacity-60",
                )}
              >
                <span className="mr-2 text-xs tabular-nums text-muted-foreground">{index + 1}</span>
                <span className={current.kind === "meaning" ? "text-xl leading-relaxed" : "text-sm leading-relaxed"}>
                  {option}
                </span>
              </button>
              {current.kind === "meaning" ? (
                <button
                  type="button"
                  onClick={() => sayViaSynth(option)}
                  aria-label={`Play option ${index + 1}`}
                  className="inline-flex w-11 shrink-0 items-center justify-center rounded-chip border border-border bg-background text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          );
        })}
      </div>

      {answered ? (
        <section
          className={cn(
            "rounded-chip border p-4",
            isCorrect ? "border-success bg-success/10" : "border-destructive bg-destructive/10",
          )}
        >
          <p className={cn("font-medium", isCorrect ? "text-success" : "text-destructive")}>
            {isCorrect ? "Correct" : "Not quite"}
          </p>
          <p className="mt-1 text-sm">
            <span lang="zh-CN" className="text-lg font-semibold">
              {current.hanzi}
            </span>{" "}
            <span>{current.pinyin}</span>
          </p>
          <p className="mt-1 text-sm text-muted-foreground">{current.en}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => speak(current)}
              className={BUTTON}
              aria-label="Hear the line again"
            >
              Hear it
            </button>
            <button type="button" ref={nextRef} onClick={advance} className={PRIMARY}>
              {itemIndex >= total - 1 ? "See summary" : "Next item"}
            </button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Press Enter to continue.</p>
        </section>
      ) : (
        <p className="text-sm text-muted-foreground">
          {current.kind === "audio"
            ? "Choose the meaning. Guess rather than stall: a wrong answer still teaches the line."
            : "Choose the Chinese line that says this. You can hear each option before choosing."}
        </p>
      )}

      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-2 text-sm text-destructive"
        >
          <p>{error}</p>
          <button type="button" onClick={retryLoad} className={BUTTON}>
            Try again
          </button>
        </div>
      ) : null}
    </div>
  );
}
