"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Eye, Pause, Play, RotateCcw, Volume2 } from "lucide-react";

import { cn } from "@/lib/utils";

export interface DialogueTurnData {
  speaker: "A" | "B";
  hanzi: string;
  pinyin: string;
  en: string;
}

export interface DialogueData {
  unitId: string;
  title: string;
  setting: string;
  turns: DialogueTurnData[];
  targetWords: string[];
  notes: string | null;
}

/**
 * Two-voice dialogue reader.
 *
 * The scene is spoken with one Mandarin voice per speaker when the browser has
 * two, so a learner can tell who is talking before they can parse the words.
 * Playback is a chain of utterances rather than a timer, because utterance
 * length is only knowable from the `end` event.
 */
export function DialogueReader({ dialogue }: { dialogue: DialogueData }) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [showPinyin, setShowPinyin] = useState(true);
  const [showEnglish, setShowEnglish] = useState(false);
  const [speed, setSpeed] = useState(0.9);
  const [supported, setSupported] = useState(true);
  /**
   * Shadowing turns the scene into a call-and-response: hear a line, repeat it
   * into the silence, then hear the next one. This is the Pimsleur move that
   * builds motor memory, and it needs no microphone to work.
   */
  const [shadow, setShadow] = useState(false);
  const [gap, setGap] = useState(1);
  const [awaitingIndex, setAwaitingIndex] = useState<number | null>(null);
  const [revealed, setRevealed] = useState<ReadonlySet<number>>(new Set());
  /**
   * Role-play: the learner takes one speaker. Their lines are not voiced; they
   * get a pause to say them while the other speaker is still spoken, which is
   * the closest thing to a scene partner without a microphone.
   */
  const [role, setRole] = useState<"none" | "A" | "B">("none");

  const voicesRef = useRef<{ A: SpeechSynthesisVoice | null; B: SpeechSynthesisVoice | null }>({
    A: null,
    B: null,
  });
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const timerRef = useRef<number | null>(null);
  // Playback intent lives in a ref so the `end` chain never reads stale state.
  const playingRef = useRef(false);
  const speedRef = useRef(speed);
  const indexRef = useRef<number | null>(null);
  const shadowRef = useRef(false);
  const gapRef = useRef(1);
  const roleRef = useRef<"none" | "A" | "B">("none");

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  useEffect(() => {
    shadowRef.current = shadow;
  }, [shadow]);

  useEffect(() => {
    gapRef.current = gap;
  }, [gap]);

  useEffect(() => {
    roleRef.current = role;
  }, [role]);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setSupported(false);
      return;
    }

    const synth = window.speechSynthesis;
    const assign = () => {
      const mandarin = synth.getVoices().filter((voice) => voice.lang.toLowerCase().startsWith("zh"));
      if (mandarin.length === 0) {
        voicesRef.current = { A: null, B: null };
        return;
      }
      // Two distinct voices when possible; the same voice is still correct,
      // just less informative for a beginner.
      voicesRef.current = {
        A: mandarin[0] ?? null,
        B: mandarin[1] ?? mandarin[0] ?? null,
      };
    };

    assign();
    synth.addEventListener?.("voiceschanged", assign);
    return () => {
      synth.removeEventListener?.("voiceschanged", assign);
    };
  }, []);

  const clearTimer = useCallback(() => {
    if (typeof window === "undefined") return;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    playingRef.current = false;
    indexRef.current = null;
    setPlaying(false);
    setActiveIndex(null);
    setAwaitingIndex(null);
    clearTimer();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }, [clearTimer]);

  useEffect(() => {
    return () => {
      playingRef.current = false;
      clearTimer();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [clearTimer]);

  const speakTurn = useCallback(
    (index: number) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
      const turn = dialogue.turns[index];
      if (!turn) return;

      const synth = window.speechSynthesis;
      synth.cancel();

      // A learner's own line is a cue, not audio: hold the floor for them.
      if (roleRef.current !== "none" && turn.speaker === roleRef.current) {
        indexRef.current = index;
        setActiveIndex(index);
        setAwaitingIndex(index);
        const hold = 900 + Math.min(6000, [...turn.hanzi].length * 300 * gapRef.current);
        timerRef.current = window.setTimeout(() => {
          setAwaitingIndex(null);
          if (!playingRef.current) return;
          const next = index + 1;
          if (next >= dialogue.turns.length) {
            stop();
            return;
          }
          speakTurn(next);
        }, hold);
        return;
      }

      indexRef.current = index;
      setActiveIndex(index);

      const utterance = new SpeechSynthesisUtterance(turn.hanzi);
      utterance.lang = "zh-CN";
      utterance.rate = speedRef.current;
      const voice = voicesRef.current[turn.speaker];
      if (voice) utterance.voice = voice;

      utterance.onend = () => {
        if (!playingRef.current) return;
        const next = index + 1;

        if (roleRef.current !== "none" && dialogue.turns[next]?.speaker === roleRef.current) {
          // The other speaker just finished; hand the floor over after a beat.
          timerRef.current = window.setTimeout(() => {
            if (playingRef.current) speakTurn(next);
          }, 280);
          return;
        }

        if (shadowRef.current) {
          // Give the learner time to say the line themselves: roughly the
          // spoken duration plus a breath, scaled by their chosen gap.
          const hold = 700 + Math.min(5000, [...turn.hanzi].length * 260 * gapRef.current);
          setAwaitingIndex(index);
          timerRef.current = window.setTimeout(() => {
            setAwaitingIndex(null);
            if (!playingRef.current) return;
            if (next >= dialogue.turns.length) {
              stop();
              return;
            }
            speakTurn(next);
          }, hold);
          return;
        }

        if (next >= dialogue.turns.length) {
          stop();
          return;
        }
        // A short breath between turns. Without it the scene sounds like a
        // single rushed paragraph.
        timerRef.current = window.setTimeout(() => {
          if (playingRef.current) speakTurn(next);
        }, 420);
      };

      utterance.onerror = () => {
        // A cancelled utterance fires `error` in some browsers; only a real
        // failure should halt playback.
        if (!playingRef.current) return;
        stop();
      };

      utteranceRef.current = utterance;
      synth.speak(utterance);
    },
    [dialogue.turns, stop],
  );

  const play = useCallback(
    (from: number) => {
      if (!supported) return;
      setRevealed(new Set());
      playingRef.current = true;
      setPlaying(true);
      speakTurn(from);
    },
    [speakTurn, supported],
  );

  const reveal = useCallback((index: number) => {
    setRevealed((current) => {
      const next = new Set(current);
      next.add(index);
      return next;
    });
  }, []);

  const toggle = useCallback(() => {
    if (playing) {
      // Pause keeps the current line visible so the learner can resume by ear.
      const resumeAt = indexRef.current ?? 0;
      stop();
      setActiveIndex(resumeAt);
      return;
    }
    const from = activeIndex !== null && activeIndex < dialogue.turns.length - 1 ? activeIndex : 0;
    play(from);
  }, [activeIndex, dialogue.turns.length, play, playing, stop]);

  const replayLine = useCallback(
    (index: number) => {
      if (!supported) return;
      playingRef.current = false;
      clearTimer();
      // Speak one line without entering scene-playback mode.
      const synth = typeof window !== "undefined" ? window.speechSynthesis : null;
      synth?.cancel();
      const turn = dialogue.turns[index];
      if (!turn || !synth) return;
      const utterance = new SpeechSynthesisUtterance(turn.hanzi);
      utterance.lang = "zh-CN";
      utterance.rate = speedRef.current;
      const voice = voicesRef.current[turn.speaker];
      if (voice) utterance.voice = voice;
      utterance.onend = () => setActiveIndex((current) => (current === index ? null : current));
      utteranceRef.current = utterance;
      setActiveIndex(index);
      setPlaying(false);
      synth.speak(utterance);
    },
    [clearTimer, dialogue.turns, supported],
  );

  const speakers = useMemo(() => {
    const labels = new Map<"A" | "B", string>();
    labels.set("A", "Speaker A");
    labels.set("B", "Speaker B");
    return labels;
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (event.code === "Space") {
        event.preventDefault();
        toggle();
      }
      if (event.key === "p") setShowPinyin((value) => !value);
      if (event.key === "e") setShowEnglish((value) => !value);
      if (event.key === "s") setShadow((value) => !value);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggle]);

  return (
    <section aria-labelledby="dialogue-heading" className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="dialogue-heading" className="text-xl font-semibold">
          Dialogue
        </h2>
        <p className="text-xs text-muted-foreground">{dialogue.setting}</p>
      </div>

      <p className="text-sm text-muted-foreground">
        {dialogue.title} · {dialogue.turns.length} turns. Every line uses vocabulary from this unit or
        earlier.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={toggle}
          disabled={!supported}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
        >
          {playing ? (
            <Pause className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Play className="h-4 w-4" aria-hidden="true" />
          )}
          {playing ? "Pause scene" : "Play scene"}
        </button>

        <button
          type="button"
          onClick={() => {
            stop();
            setShadow((value) => !value);
            setRole("none");
          }}
          aria-pressed={shadow}
          disabled={!supported}
          className={cn(
            "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
            shadow ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-accent",
          )}
        >
          Shadow
        </button>

        <div className="flex items-center gap-1.5" role="group" aria-label="Role play">
          {(["none", "A", "B"] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => {
                stop();
                setShadow(false);
                setRole(value);
              }}
              aria-pressed={role === value}
              disabled={!supported}
              className={cn(
                "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50",
                role === value
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border hover:bg-accent",
              )}
            >
              {value === "none" ? "Both voices" : `I'm ${value}`}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            stop();
            setActiveIndex(0);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm font-medium transition-colors hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          Reset
        </button>

        <div className="flex items-center gap-1.5" role="group" aria-label="Playback speed">
          {[0.7, 0.9, 1.1].map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setSpeed(value)}
              aria-pressed={speed === value}
              className={cn(
                "rounded-md border px-2 py-1 text-xs font-medium tabular-nums transition-colors",
                speed === value
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border hover:bg-accent",
              )}
            >
              {value.toFixed(1)}×
            </button>
          ))}
        </div>

        {shadow ? (
          <div className="flex items-center gap-1.5" role="group" aria-label="Repeat pause length">
            <span className="text-xs text-muted-foreground">Pause</span>
            {[1, 1.5, 2].map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setGap(value)}
                aria-pressed={gap === value}
                className={cn(
                  "rounded-md border px-2 py-1 text-xs font-medium tabular-nums transition-colors",
                  gap === value
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border hover:bg-accent",
                )}
              >
                {value}×
              </button>
            ))}
          </div>
        ) : null}

        <button
          type="button"
          onClick={() => setShowPinyin((value) => !value)}
          aria-pressed={showPinyin}
          className={cn(
            "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
            showPinyin ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-accent",
          )}
        >
          Pinyin
        </button>

        <button
          type="button"
          onClick={() => setShowEnglish((value) => !value)}
          aria-pressed={showEnglish}
          className={cn(
            "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
            showEnglish ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-accent",
          )}
        >
          English
        </button>
      </div>

      {shadow ? (
        <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          Shadowing: listen, then say the line out loud into the pause. The text of the line you are
          hearing stays hidden until the scene moves on, so your ears do the work.
        </p>
      ) : null}

      {role !== "none" ? (
        <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          Playing as {role}: your{" "}
          {dialogue.turns.filter((turn) => turn.speaker === role).length} lines are not voiced. You
          get a pause to say each one out loud; the other speaker is still voiced, so the scene keeps
          its rhythm.
        </p>
      ) : null}

      {!supported ? (
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
          This browser cannot speak. Install a Mandarin system voice to hear the scene; the text still
          works.
        </p>
      ) : null}

      <ol className="space-y-2" aria-label={`Dialogue: ${dialogue.title}`}>
        {dialogue.turns.map((turn, index) => {
          const isActive = activeIndex === index;
          const isA = turn.speaker === "A";
          const isAwaiting = awaitingIndex === index;
          const hidden = shadow && isActive && !revealed.has(index);
          return (
            <li
              key={`${turn.speaker}-${index}`}
              className={cn(
                "flex gap-3 rounded-xl border p-3 transition-colors",
                isActive ? "border-primary bg-accent" : "border-border bg-card",
              )}
            >
              <span
                className={cn(
                  "mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                  isA
                    ? "bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-200"
                    : "bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-200",
                )}
                aria-hidden="true"
              >
                {turn.speaker}
              </span>

              <div className="min-w-0 flex-1">
                {hidden ? (
                  <p className="text-sm italic text-muted-foreground">
                    {isAwaiting ? "Your turn — say it out loud." : "Listen…"}
                  </p>
                ) : (
                  <>
                    <p className="text-base leading-relaxed" lang="zh-CN">
                      {turn.hanzi}
                    </p>
                    {showPinyin ? (
                      <p className="mt-0.5 text-sm text-muted-foreground">{turn.pinyin}</p>
                    ) : null}
                    {showEnglish ? (
                      <p className="mt-0.5 text-sm text-foreground/70">{turn.en}</p>
                    ) : null}
                  </>
                )}
                {isAwaiting ? (
                  <span className="mt-1 inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                    {role !== "none" && turn.speaker === role ? "Say your line" : "Repeat now"}
                  </span>
                ) : null}
                <span className="sr-only">{speakers.get(turn.speaker)}</span>
              </div>

              {hidden ? (
                <button
                  type="button"
                  onClick={() => reveal(index)}
                  aria-label={`Reveal line ${index + 1}`}
                  className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <Eye className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => replayLine(index)}
                  disabled={!supported}
                  aria-label={`Play line ${index + 1}: ${turn.hanzi}`}
                  className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-40"
                >
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </li>
          );
        })}
      </ol>

      <p aria-live="polite" className="sr-only">
        {awaitingIndex !== null
          ? `Your turn: line ${awaitingIndex + 1}.`
          : playing && activeIndex !== null
            ? `Line ${activeIndex + 1} of ${dialogue.turns.length}.`
            : ""}
      </p>

      {dialogue.notes ? (
        <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          {dialogue.notes}
        </p>
      ) : null}

      <p className="text-xs text-muted-foreground">
        Space plays or pauses. S toggles shadowing, P toggles pinyin, E toggles English.
      </p>
    </section>
  );
}
