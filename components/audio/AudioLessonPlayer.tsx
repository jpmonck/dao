"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { AnimatePresence, m } from "framer-motion";
import {
  ChevronDown,
  Languages,
  List,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Type,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  segmentIndexAt,
  type AudioSegment,
  type ExpectSpec,
  type LessonScript,
  type LessonSection,
  type LessonSectionId,
  type ToneChoice,
} from "@/lib/audio/types";
import { HanziStage } from "./HanziStage";
import { ShadowButton } from "./ShadowButton";

const SECTION_LABELS: Record<LessonSectionId, string> = {
  warmup: "Warmup",
  ear: "Ear",
  mouth: "Mouth",
  tone: "Tone",
  chunk: "Chunks",
  exchange: "Exchange",
  recall: "Recall",
  close: "Close",
};

type VoiceState = "pending" | "ready" | "missing";
type SpeechSpeed = 0.75 | 1;

function now(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function formatClock(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

function formatRemaining(ms: number): string {
  if (ms <= 0) return "Lesson complete";
  const minutes = Math.ceil(ms / 60000);
  if (minutes <= 1) return "Less than a minute left";
  return `${minutes} min left`;
}

function segmentLabel(segment: AudioSegment): string {
  return (
    segment.display?.hanzi ??
    segment.display?.scene ??
    segment.prompt ??
    segment.speak?.text ??
    segment.expect?.answer ??
    "Beat"
  );
}

function choiceIsCorrect(choice: ToneChoice, expect: ExpectSpec): boolean {
  if (expect.tone !== undefined) {
    return choice.tone === expect.tone;
  }
  if (expect.answer) {
    return choice.label === expect.answer || choice.id === expect.answer;
  }
  return true;
}

function CountdownRing({
  fraction,
  seconds,
}: {
  fraction: number;
  seconds: number;
}) {
  const size = 52;
  const radius = 22;
  const circumference = 2 * Math.PI * radius;
  const visible = clamp(fraction, 0, 1) * circumference;

  return (
    <div
      className="flex shrink-0 flex-col items-center gap-1"
      role="timer"
      aria-label={`${seconds} seconds to respond`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={3}
          className="stroke-border"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={3}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference - visible}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          className="stroke-primary transition-[stroke-dashoffset] ease-linear"
        />
      </svg>
      <span className="text-xs tabular-nums text-muted-foreground">
        {seconds}s
      </span>
    </div>
  );
}

export interface LessonPlayerEvent {
  type: "start" | "segment" | "answer" | "abandon" | "complete";
  at: number;
  segmentId?: string;
  correct?: boolean;
  section?: LessonSectionId;
}

export function AudioLessonPlayer({
  script,
  onEvent,
}: {
  script: LessonScript;
  /** Optional telemetry sink. Called at most a few times per minute. */
  onEvent?: (event: LessonPlayerEvent) => void;
}) {
  const segments = script.segments;
  const startMs = segments[0]?.atMs ?? 0;

  const endMs = useMemo(() => {
    const last = segments[segments.length - 1];
    const segmentEnd = last ? last.atMs + Math.max(0, last.durationMs) : 0;
    const declared = Number.isFinite(script.totalMs) ? script.totalMs : 0;
    return Math.max(declared, segmentEnd, 1);
  }, [segments, script.totalMs]);

  const [elapsedMs, setElapsedMs] = useState(startMs);
  const [playing, setPlaying] = useState(false);
  const [activation, setActivation] = useState(0);
  const [speed, setSpeed] = useState<SpeechSpeed>(1);
  const [showPinyin, setShowPinyin] = useState(true);
  const [showEnglish, setShowEnglish] = useState(true);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [voiceState, setVoiceState] = useState<VoiceState>("pending");
  /**
   * A clip that fails to load used to leave the timeline running silently: the
   * learner heard nothing, saw the progress bar move, and had no way to tell a
   * broken network from a lesson with a quiet stretch. The element reports the
   * failure, so the player can say so.
   */
  const [clipState, setClipState] = useState<"ok" | "missing">("ok");
  const [choiceResult, setChoiceResult] = useState<{
    index: number;
    choiceId: string;
    correct: boolean;
  } | null>(null);

  const clockRef = useRef({ wall: now(), elapsed: startMs });
  const lastPublishRef = useRef(0);
  const completedRef = useRef(false);
  const reportedSectionRef = useRef<LessonSectionId | null>(null);
  const startedRef = useRef(false);
  const lastSpokenRef = useRef<string | null>(null);
  const advanceTimerRef = useRef<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const voiceRef = useRef<{
    zh: SpeechSynthesisVoice | null;
    en: SpeechSynthesisVoice | null;
  }>({ zh: null, en: null });
  // Tracks only the Mandarin voice; the notice is Mandarin-specific.
  const voiceStateRef = useRef<VoiceState>("pending");
  const speedRef = useRef<SpeechSpeed>(speed);
  const keyboardHandlerRef = useRef<(event: KeyboardEvent) => void>(() => {});
  const rowRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  const transcriptId = useId();

  const activeIndex = useMemo(
    () => segmentIndexAt(segments, elapsedMs),
    [segments, elapsedMs],
  );
  const active = activeIndex >= 0 ? segments[activeIndex] ?? null : null;
  const activeSectionId = active?.section ?? null;

  const railSections = useMemo<LessonSection[]>(() => {
    const computed = new Map<LessonSectionId, { startMs: number; endMs: number }>();
    segments.forEach((segment) => {
      const current = computed.get(segment.section);
      const end = segment.atMs + Math.max(0, segment.durationMs);
      if (!current) {
        computed.set(segment.section, { startMs: segment.atMs, endMs: end });
      } else {
        current.startMs = Math.min(current.startMs, segment.atMs);
        current.endMs = Math.max(current.endMs, end);
      }
    });

    const derived = Array.from(computed, ([id, value]) => ({
      id,
      label: SECTION_LABELS[id],
      startMs: value.startMs,
      endMs: value.endMs,
    }));
    if (script.sections.length === 0) return derived;

    const known = new Set(script.sections.map((section) => section.id));
    return [
      ...script.sections,
      ...derived.filter((section) => !known.has(section.id)),
    ];
  }, [script.sections, segments]);

  const transcriptGroups = useMemo(() => {
    const order: LessonSectionId[] = [];
    const seen = new Set<LessonSectionId>();
    script.sections.forEach((section) => {
      if (!seen.has(section.id)) {
        seen.add(section.id);
        order.push(section.id);
      }
    });
    segments.forEach((segment) => {
      if (!seen.has(segment.section)) {
        seen.add(segment.section);
        order.push(segment.section);
      }
    });

    return order
      .map((id) => {
        const section = railSections.find((entry) => entry.id === id);
        const items = segments
          .map((segment, index) => ({ segment, index }))
          .filter((entry) => entry.segment.section === id);
        return {
          id,
          label: section?.label ?? SECTION_LABELS[id],
          items,
        };
      })
      .filter((group) => group.items.length > 0);
  }, [railSections, script.sections, segments]);

  const needsMandarinSpeech = useMemo(
    () =>
      segments.some(
        (segment) =>
          Boolean(segment.speak?.text) &&
          segment.speak?.lang !== "en" &&
          !(segment.audioKey && script.audio?.[segment.audioKey]),
      ),
    [script.audio, segments],
  );

  const expect = active?.expect ?? null;
  const responseMs = expect ? Math.max(0, expect.responseMs) : 0;
  // The spoken prompt runs first; the countdown only opens afterwards.
  const leadMs = expect?.leadMs ?? 0;
  const gapOpenMs = active ? active.atMs + leadMs : 0;
  const gapRemainingMs =
    expect && active
      ? Math.max(0, gapOpenMs + responseMs - elapsedMs)
      : 0;
  const gap =
    expect && active
      ? {
          remainingMs: gapRemainingMs,
          seconds: Math.ceil(gapRemainingMs / 1000),
          fraction:
            responseMs > 0 ? clamp(gapRemainingMs / responseMs, 0, 1) : 0,
          /** True while the prompt is still playing and the gap has not opened. */
          pending: elapsedMs < gapOpenMs,
        }
      : null;
  const activeResult =
    choiceResult && choiceResult.index === activeIndex ? choiceResult : null;

  const progress = clamp(elapsedMs / endMs, 0, 1);
  const hasChoices = Boolean(expect?.choices?.length);
  const voiceNotice = needsMandarinSpeech && voiceState === "missing";

  const getAudioEl = useCallback((): HTMLAudioElement | null => {
    if (typeof window === "undefined" || typeof Audio === "undefined") {
      return null;
    }
    if (!audioRef.current) {
      const element = new Audio();
      element.preload = "auto";
      element.addEventListener("error", () => setClipState("missing"));
      element.addEventListener("playing", () => setClipState("ok"));
      audioRef.current = element;
    }
    return audioRef.current;
  }, []);

  const stopAudio = useCallback(() => {
    audioRef.current?.pause();
  }, []);

  const cancelSpeech = useCallback(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }
    window.speechSynthesis.cancel();
  }, []);

  const clearAdvanceTimer = useCallback(() => {
    if (typeof window === "undefined") return;
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  }, []);

  const speak = useCallback((text: string, baseRate: number, lang: "zh" | "en" = "zh") => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }
    if (typeof SpeechSynthesisUtterance === "undefined") return;
    // Mandarin is skipped when no Mandarin voice exists (text-only mode).
    // English still plays, using the browser default voice as a fallback.
    if (lang === "zh" && voiceStateRef.current === "missing") return;

    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang === "en" ? "en-US" : "zh-CN";
    utterance.rate = clamp((baseRate || 1) * speedRef.current, 0.1, 2);
    const voice = voiceRef.current[lang];
    if (voice) {
      utterance.voice = voice;
    }
    // Keep a reference so browsers do not garbage-collect an in-flight utterance.
    utteranceRef.current = utterance;
    synth.speak(utterance);
  }, []);

  const syncClock = useCallback(
    (ms: number): number => {
      const clamped = clamp(ms, 0, endMs);
      clockRef.current = { wall: now(), elapsed: clamped };
      return clamped;
    },
    [endMs],
  );

  const seekTo = useCallback(
    (ms: number) => {
      clearAdvanceTimer();
      cancelSpeech();
      stopAudio();
      setElapsedMs(syncClock(ms));
      setChoiceResult(null);
      setActivation((value) => value + 1);
    },
    [cancelSpeech, clearAdvanceTimer, stopAudio, syncClock],
  );

  const togglePlay = useCallback(() => {
    if (segments.length === 0) return;

    if (playing) {
      const live = clockRef.current.elapsed + (now() - clockRef.current.wall);
      setElapsedMs(syncClock(live));
      setPlaying(false);
      cancelSpeech();
      stopAudio();
      clearAdvanceTimer();
      return;
    }

    const restart = elapsedMs >= endMs - 200;
    const from = restart ? startMs : elapsedMs;
    clockRef.current = { wall: now(), elapsed: from };
    setElapsedMs(from);
    setChoiceResult(null);
    setActivation((value) => value + 1);
    setPlaying(true);
    if (!startedRef.current) {
      startedRef.current = true;
      onEvent?.({ type: "start", at: Date.now() });
    }
  }, [
    cancelSpeech,
    clearAdvanceTimer,
    elapsedMs,
    endMs,
    playing,
    segments.length,
    startMs,
    stopAudio,
    syncClock,
  ]);

  const goNext = useCallback(() => {
    if (segments.length === 0) return;
    if (activeIndex >= segments.length - 1) {
      seekTo(endMs);
      return;
    }
    seekTo(segments[activeIndex + 1].atMs);
  }, [activeIndex, endMs, segments, seekTo]);

  const goPrev = useCallback(() => {
    if (segments.length === 0) return;
    if (activeIndex <= 0) {
      seekTo(startMs);
      return;
    }
    seekTo(segments[activeIndex - 1].atMs);
  }, [activeIndex, segments, seekTo, startMs]);

  const restartSection = useCallback(() => {
    if (!active) {
      seekTo(startMs);
      return;
    }
    const section = railSections.find((entry) => entry.id === active.section);
    seekTo(section ? section.startMs : active.atMs);
  }, [active, railSections, seekTo, startMs]);

  const choose = useCallback(
    (choice: ToneChoice) => {
      const segment = segments[activeIndex];
      const spec = segment?.expect;
      if (!segment || !spec) return;

      const correct = choiceIsCorrect(choice, spec);
      setChoiceResult({ index: activeIndex, choiceId: choice.id, correct });
      onEvent?.({
        type: "answer",
        at: Date.now(),
        segmentId: segment.id,
        correct,
        section: segment.section,
      });
      speak(correct ? "对" : "再试一次", 1);

      if (!correct) return;
      const next = segments[activeIndex + 1];
      if (!next) return;

      clearAdvanceTimer();
      if (typeof window === "undefined") return;
      advanceTimerRef.current = window.setTimeout(() => {
        advanceTimerRef.current = null;
        seekTo(next.atMs);
      }, 700);
    },
    [activeIndex, clearAdvanceTimer, segments, seekTo, speak],
  );

  const skipGap = useCallback(() => {
    const next = segments[activeIndex + 1];
    seekTo(next ? next.atMs : endMs);
  }, [activeIndex, endMs, segments, seekTo]);

  const replayModel = useCallback(() => {
    if (!active) return;
    const source = active.audioKey ? script.audio?.[active.audioKey] : undefined;
    if (source) {
      cancelSpeech();
      const player = getAudioEl();
      if (player) {
        player.src = source;
        player.currentTime = 0;
        void player.play().catch(() => {
          // Browsers may block playback without a gesture.
        });
      }
      return;
    }
    if (active.speak?.text) {
      speak(active.speak.text, active.speak.rate ?? 1, active.speak.lang ?? "zh");
    }
  }, [active, cancelSpeech, getAudioEl, script.audio, speak]);

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      voiceStateRef.current = "missing";
      setVoiceState("missing");
      return;
    }

    const synth = window.speechSynthesis;
    let disposed = false;

    const pickVoice = () => {
      const voices = synth.getVoices();
      const mandarin =
        voices.find((voice) => voice.lang.toLowerCase().startsWith("zh")) ??
        null;
      const english =
        voices.find((voice) => voice.lang.toLowerCase().startsWith("en")) ??
        null;

      voiceRef.current = { zh: mandarin, en: english };

      if (mandarin) {
        voiceStateRef.current = "ready";
        if (!disposed) setVoiceState("ready");
        return;
      }

      if (voices.length > 0) {
        voiceStateRef.current = "missing";
        if (!disposed) setVoiceState("missing");
      }
    };

    pickVoice();
    synth.addEventListener("voiceschanged", pickVoice);

    return () => {
      disposed = true;
      synth.removeEventListener("voiceschanged", pickVoice);
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!playing || segments.length === 0) return;

    let frame = 0;
    let cancelled = false;

    const tick = () => {
      if (cancelled) return;
      const time = now();
      let ms = clockRef.current.elapsed + (time - clockRef.current.wall);

      if (ms >= endMs) {
        clockRef.current = { wall: time, elapsed: endMs };
        setElapsedMs(endMs);
        setPlaying(false);
        cancelSpeech();
        stopAudio();
        return;
      }

      const index = segmentIndexAt(segments, ms);
      const segment = segments[index];
      const segmentResponseMs = segment?.expect?.responseMs ?? 0;
      const segmentLeadMs = segment?.expect?.leadMs ?? 0;

      if (segment && segmentResponseMs > 0) {
        const deadline = segment.atMs + segmentLeadMs + segmentResponseMs;
        if (ms >= deadline) {
          cancelSpeech();
          stopAudio();

          if (index + 1 < segments.length) {
            const target = Math.max(
              segments[index + 1].atMs,
              Math.min(deadline, endMs),
            );
            clockRef.current = { wall: time, elapsed: target };
            ms = target;
            setElapsedMs(target);
          } else {
            clockRef.current = { wall: time, elapsed: endMs };
            setElapsedMs(endMs);
            setPlaying(false);
            if (!completedRef.current) {
              completedRef.current = true;
              onEvent?.({ type: "complete", at: Date.now() });
            }
            return;
          }
        }
      }

      if (time - lastPublishRef.current >= 50) {
        lastPublishRef.current = time;
        setElapsedMs(ms);
      }

      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [cancelSpeech, endMs, onEvent, playing, segments, stopAudio]);

  // Report each section once so the server can see where a learner dropped off.
  useEffect(() => {
    const segment = segments[activeIndex];
    if (!segment) return;
    if (reportedSectionRef.current === segment.section) return;
    reportedSectionRef.current = segment.section;
    onEvent?.({ type: "segment", at: Date.now(), segmentId: segment.id, section: segment.section });
  }, [activeIndex, onEvent, segments]);

  // A learner who leaves mid-lesson is the most informative signal we get.
  useEffect(() => {
    return () => {
      if (startedRef.current && !completedRef.current) {
        onEvent?.({ type: "abandon", at: Date.now() });
      }
    };
  }, [onEvent]);

  useEffect(() => {
    if (!playing) return;
    const segment = segments[activeIndex];
    if (!segment) return;

    const marker = `${activation}:${activeIndex}`;
    if (lastSpokenRef.current === marker) return;
    lastSpokenRef.current = marker;

    stopAudio();
    cancelSpeech();

    const source = segment.audioKey ? script.audio?.[segment.audioKey] : undefined;
    if (source) {
      const player = getAudioEl();
      if (!player) return;
      player.src = source;
      player.currentTime = 0;
      player.playbackRate = 1;
      void player.play().catch(() => {
        // Playback can be blocked until the learner interacts.
      });
      return;
    }

    if (segment.speak?.text) {
      speak(
        segment.speak.text,
        segment.speak.rate ?? 1,
        segment.speak.lang ?? "zh",
      );
    }
  }, [
    activation,
    activeIndex,
    getAudioEl,
    playing,
    script.audio,
    segments,
    speak,
  ]);

  useEffect(() => {
    clearAdvanceTimer();
  }, [activeIndex, clearAdvanceTimer]);

  useEffect(() => {
    keyboardHandlerRef.current = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.isContentEditable) return;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (event.key === " " || event.code === "Space") {
        if (target?.closest("button, a, [role='button'], [role='switch']")) {
          return;
        }
        event.preventDefault();
        togglePlay();
        return;
      }

      if (event.key === "ArrowLeft") {
        event.preventDefault();
        goPrev();
        return;
      }

      if (event.key === "ArrowRight") {
        event.preventDefault();
        goNext();
        return;
      }

      if (/^[1-4]$/.test(event.key)) {
        const choices = segments[activeIndex]?.expect?.choices;
        const choice = choices?.[Number(event.key) - 1];
        if (!choice) return;
        event.preventDefault();
        choose(choice);
      }
    };
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const listener = (event: KeyboardEvent) => keyboardHandlerRef.current(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  useEffect(() => {
    if (!transcriptOpen || typeof window === "undefined") return;
    const frame = window.requestAnimationFrame(() => {
      const row = rowRefs.current.get(activeIndex);
      if (row && typeof row.scrollIntoView === "function") {
        row.scrollIntoView({ block: "nearest" });
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeIndex, transcriptOpen]);

  useEffect(() => {
    return () => {
      if (typeof window === "undefined") return;
      if (advanceTimerRef.current !== null) {
        window.clearTimeout(advanceTimerRef.current);
        advanceTimerRef.current = null;
      }
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      const player = audioRef.current;
      if (player) {
        player.pause();
        player.removeAttribute("src");
      }
    };
  }, []);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-6 text-foreground">
      <header className="space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
          <div className="min-w-0">
            {/*
              h2, not h1: this player is always embedded in the unit page,
              whose own h1 is the same unit title. Two identical h1s gave one
              document two titles and a screen-reader outline that restarts in
              the middle of the page.
            */}
            <h2 lang="zh-CN" className="text-lg font-semibold sm:text-xl">
              {script.title}
            </h2>
            <p lang="zh-CN" className="text-sm text-muted-foreground">{script.subtitle}</p>
          </div>
          <p className="shrink-0 text-xs text-muted-foreground sm:text-sm">
            {formatRemaining(endMs - elapsedMs)}
          </p>
        </div>

        {voiceNotice ? (
          <p role="status" className="text-xs text-warning">
            No Mandarin voice installed — text-only mode
          </p>
        ) : null}

        {clipState === "missing" ? (
          <p role="status" className="text-xs text-warning">
            An audio clip did not load, so this part is silent. The text is below,
            and reloading the page tries the clip again. Nothing you have answered
            is lost.
          </p>
        ) : null}
      </header>

      <div className="space-y-2">
        {railSections.length > 0 ? (
          <div
            className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1"
            role="group"
            aria-label="Lesson sections"
          >
            {railSections.map((section) => {
              const isActive = section.id === activeSectionId;
              return (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => seekTo(section.startMs)}
                  aria-current={isActive ? "step" : undefined}
                  className={cn(
                    "shrink-0 rounded-full px-2.5 py-1 text-xs transition-colors",
                    isActive
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-primary/10 hover:text-foreground",
                  )}
                >
                  {section.label}
                </button>
              );
            })}
          </div>
        ) : null}

        <div
          className="h-1 w-full overflow-hidden rounded-full bg-secondary"
          role="progressbar"
          aria-label="Lesson progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
        >
          <div
            className="h-full rounded-full bg-primary transition-[width] ease-linear"
            style={{ width: `${progress * 100}%` }}
          />
        </div>
        <div className="flex justify-between text-[11px] tabular-nums text-muted-foreground">
          <span>{formatClock(elapsedMs)}</span>
          <span>{formatClock(endMs)}</span>
        </div>
      </div>

      <HanziStage
        segment={active}
        showPinyin={showPinyin}
        showEnglish={showEnglish}
      />

      {active && expect ? (
        <section
          aria-label="Your turn to respond"
          className="rounded-chip border border-border bg-card p-4"
        >
          <div className="flex items-start gap-3 sm:gap-4">
            <div className="min-w-0 flex-1 space-y-3">
              <p className="text-sm font-medium">{active.prompt ?? "Your turn"}</p>

              {expect.choices?.length ? (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {expect.choices.map((choice, index) => {
                    const selected = activeResult?.choiceId === choice.id;
                    const correctSelected = selected && activeResult?.correct;
                    const wrongSelected = selected && activeResult && !activeResult.correct;
                    return (
                      <Button
                        key={choice.id}
                        type="button"
                        variant="outline"
                        disabled={Boolean(activeResult?.correct)}
                        onClick={() => choose(choice)}
                        aria-label={`Choice ${index + 1}: ${choice.label}`}
                        className={cn(
                          "h-auto min-h-11 justify-start gap-2 whitespace-normal rounded-chip px-3 py-2 text-left text-sm shadow-none",
                          correctSelected &&
                            "border-success bg-success/10 text-success",
                          wrongSelected &&
                            "border-destructive bg-destructive/10 text-destructive",
                        )}
                      >
                        <span className="text-xs text-muted-foreground">
                          {index + 1}
                        </span>
                        <span className="flex-1">{choice.label}</span>
                        {choice.hint ? (
                          <span className="text-xs text-muted-foreground">
                            {choice.hint}
                          </span>
                        ) : null}
                      </Button>
                    );
                  })}
                </div>
              ) : null}

              {activeResult ? (
                <p
                  role="status"
                  className={cn(
                    "text-sm",
                    activeResult.correct
                      ? "text-success"
                      : "text-destructive",
                  )}
                >
                  {activeResult.correct ? "Correct" : "Not quite. Try again."}
                </p>
              ) : null}

              {activeResult && !activeResult.correct && expect.answer ? (
                <p className="text-sm text-muted-foreground">
                  Answer:{" "}
                  <span lang="zh-CN" className="text-foreground">
                    {expect.answer}
                  </span>
                  {expect.pinyin ? <span> ({expect.pinyin})</span> : null}
                </p>
              ) : null}

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="shadow-none"
                  onClick={skipGap}
                >
                  I said it
                </Button>
                <span className="text-xs text-muted-foreground">
                  {hasChoices ? "Pick an answer." : "Say it aloud."}
                </span>
              </div>
            </div>

            {gap ? (
              <CountdownRing fraction={gap.fraction} seconds={gap.seconds} />
            ) : null}
          </div>
        </section>
      ) : null}

      <div className="space-y-2">
        <section
          aria-label="Playback controls"
          className="space-y-3 rounded-chip border border-border bg-card p-3 sm:p-4"
        >
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="icon-lg"
              onClick={togglePlay}
              disabled={segments.length === 0}
              aria-label={playing ? "Pause" : "Play"}
              title={playing ? "Pause (space)" : "Play (space)"}
            >
              {playing ? (
                <Pause aria-hidden="true" />
              ) : (
                <Play aria-hidden="true" />
              )}
            </Button>

            <Button
              type="button"
              size="icon"
              variant="ghost"
              onClick={goPrev}
              aria-label="Previous segment"
              title="Previous segment (left arrow)"
            >
              <SkipBack aria-hidden="true" />
            </Button>

            <Button
              type="button"
              size="icon"
              variant="ghost"
              onClick={goNext}
              aria-label="Next segment"
              title="Next segment (right arrow)"
            >
              <SkipForward aria-hidden="true" />
            </Button>

            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={restartSection}
              title="Restart this section"
            >
              <RotateCcw aria-hidden="true" />
              Restart section
            </Button>

            <div
              className="flex items-center gap-1 sm:ml-auto"
              role="group"
              aria-label="Speech speed"
            >
              {([0.75, 1] as const).map((value) => (
                <Button
                  key={value}
                  type="button"
                  size="sm"
                  variant={speed === value ? "secondary" : "ghost"}
                  aria-pressed={speed === value}
                  onClick={() => {
                    speedRef.current = value;
                    setSpeed(value);
                  }}
                  className="shadow-none"
                >
                  {value}x
                </Button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-pressed={showPinyin}
              onClick={() => setShowPinyin((value) => !value)}
              className={cn(
                "border border-border shadow-none",
                showPinyin && "bg-primary/10 text-primary",
              )}
            >
              <Type aria-hidden="true" />
              Pinyin
            </Button>

            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-pressed={showEnglish}
              onClick={() => setShowEnglish((value) => !value)}
              className={cn(
                "border border-border shadow-none",
                showEnglish && "bg-primary/10 text-primary",
              )}
            >
              <Languages aria-hidden="true" />
              English
            </Button>

            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-expanded={transcriptOpen}
              aria-controls={transcriptId}
              onClick={() => setTranscriptOpen((value) => !value)}
              className="border border-border shadow-none"
            >
              <List aria-hidden="true" />
              Transcript
              <ChevronDown
                aria-hidden="true"
                className={cn(
                  "transition-transform",
                  transcriptOpen && "rotate-180",
                )}
              />
            </Button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <p className="text-xs text-muted-foreground">
              Record yourself, then compare with the model.
            </p>
            <ShadowButton
              onPlayModel={replayModel}
              modelLabel={active ? segmentLabel(active) : undefined}
            />
          </div>
        </section>

        <AnimatePresence initial={false}>
          {transcriptOpen ? (
            <m.div
              id={transcriptId}
              key="transcript"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              className="overflow-hidden"
            >
              <div className="max-h-80 overflow-y-auto rounded-chip border border-border">
                {transcriptGroups.length === 0 ? (
                  <p className="px-3 py-4 text-sm text-muted-foreground">
                    No transcript for this lesson.
                  </p>
                ) : (
                  transcriptGroups.map((group) => (
                    <div key={group.id}>
                      <p className="sticky top-0 z-10 bg-secondary px-3 py-1.5 text-[11px] font-medium text-muted-foreground">
                        {group.label}
                      </p>
                      <ul>
                        {group.items.map(({ segment, index }) => {
                          const isActive = index === activeIndex;
                          return (
                            <li key={segment.id}>
                              <button
                                ref={(node) => {
                                  if (node) {
                                    rowRefs.current.set(index, node);
                                  } else {
                                    rowRefs.current.delete(index);
                                  }
                                }}
                                type="button"
                                onClick={() => seekTo(segment.atMs)}
                                aria-current={isActive ? "true" : undefined}
                                className={cn(
                                  "flex w-full items-start gap-3 px-3 py-2 text-left text-sm transition-colors",
                                  isActive
                                    ? "bg-primary/10 text-primary"
                                    : "hover:bg-secondary/60",
                                )}
                              >
                                <span className="w-10 shrink-0 pt-0.5 text-[11px] tabular-nums text-muted-foreground">
                                  {formatClock(segment.atMs)}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate">
                                    {segmentLabel(segment)}
                                  </span>
                                  {segment.prompt ? (
                                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                                      {segment.prompt}
                                    </span>
                                  ) : null}
                                </span>
                                {segment.expect?.choices?.length ? (
                                  <span className="shrink-0 rounded-chip border border-border px-1 text-[10px] text-muted-foreground">
                                    choice
                                  </span>
                                ) : null}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))
                )}
              </div>
            </m.div>
          ) : null}
        </AnimatePresence>
      </div>

      <p className="text-center text-[11px] text-muted-foreground">
        Space plays or pauses, left and right change segment
        {hasChoices ? ", and 1 to 4 answer a choice" : ""}.
      </p>
    </div>
  );
}
