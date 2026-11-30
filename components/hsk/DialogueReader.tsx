"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Eye, Pause, Play, RotateCcw, Volume2 } from "lucide-react";

import { FeedbackFlag } from "@/components/feedback/FeedbackFlag";
import { cn } from "@/lib/utils";

export interface DialogueTurnData {
  speaker: "A" | "B";
  hanzi: string;
  pinyin: string;
  en: string;
  /**
   * The recorded clip for this exact line, resolved on the server by
   * `dialogueAudioForText(unitId, hanzi)`, or `null` when the corpus has no
   * recording for it. There is no second mapping and no fallback voice: a
   * missing clip is shown as missing.
   */
  audio: string | null;
}

export interface DialogueData {
  unitId: string;
  title: string;
  setting: string;
  turns: DialogueTurnData[];
  targetWords: string[];
  notes: string | null;
}

/** A line with no clip still gets reading time, not a browser voice. */
const MISSING_LINE_HOLD_MS = 900;
const BETWEEN_TURNS_MS = 420;
const ROLE_HANDOVER_MS = 280;

/**
 * Two-voice dialogue reader.
 *
 * Playback is the recorded corpus. Every clip was rendered from the published
 * text with that speaker's talker, so what the learner hears is the recording
 * the rest of the course is built on — not a machine voice standing in for it.
 * A line with no clip is labelled missing, left silent, and its control is
 * disabled; there is no synthesised substitute, because a button that promises
 * audio the course does not have is the dishonesty this reader used to ship.
 *
 * The scene is a chain of `<audio>` `ended` events rather than a timer, because
 * clip length is only knowable from the element. One element plays one line at
 * a time, so two turns can never overlap, and the element is paused on unmount.
 */
export function DialogueReader({ dialogue }: { dialogue: DialogueData }) {
  const turns = dialogue.turns;
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [showPinyin, setShowPinyin] = useState(true);
  const [showEnglish, setShowEnglish] = useState(false);
  const [speed, setSpeed] = useState(0.9);
  /**
   * Shadowing turns the scene into a call-and-response: hear a line, repeat it
   * into the silence, then hear the next one. This is the Pimsleur move that
   * builds motor memory, and it needs no microphone to work.
   */
  const [shadow, setShadow] = useState(false);
  const [gap, setGap] = useState(1);
  const [awaitingIndex, setAwaitingIndex] = useState<number | null>(null);
  const [revealed, setRevealed] = useState<ReadonlySet<number>>(new Set<number>());
  /**
   * Role-play: the learner takes one speaker. Their lines are not voiced; they
   * get a pause to say them while the other speaker is still spoken, which is
   * the closest thing to a scene partner without a microphone.
   */
  const [role, setRole] = useState<"none" | "A" | "B">("none");
  /** A playback failure is reported, never papered over with another voice. */
  const [notice, setNotice] = useState<string | null>(null);

  const missing = useMemo(() => {
    const out: number[] = [];
    turns.forEach((turn, index) => {
      if (!turn.audio) out.push(index);
    });
    return out;
  }, [turns]);
  const playable = turns.length - missing.length;

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timerRef = useRef<number | null>(null);
  // Playback intent lives in a ref so the `ended` chain never reads stale state.
  const playingRef = useRef(false);
  const speedRef = useRef(speed);
  const indexRef = useRef<number | null>(null);
  const shadowRef = useRef(false);
  const gapRef = useRef(1);
  const roleRef = useRef<"none" | "A" | "B">("none");
  // The chain calls the next turn; the ref breaks the callback cycle.
  const playTurnRef = useRef<(index: number) => void>(() => {});

  useEffect(() => {
    speedRef.current = speed;
    if (audioRef.current) audioRef.current.playbackRate = speed;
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

  const clearTimer = useCallback(() => {
    if (typeof window === "undefined") return;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const schedule = useCallback(
    (ms: number, run: () => void) => {
      clearTimer();
      if (typeof window === "undefined") return;
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        run();
      }, ms);
    },
    [clearTimer],
  );

  const stop = useCallback(() => {
    playingRef.current = false;
    indexRef.current = null;
    setPlaying(false);
    setActiveIndex(null);
    setAwaitingIndex(null);
    clearTimer();
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
  }, [clearTimer]);

  useEffect(() => {
    return () => {
      playingRef.current = false;
      clearTimer();
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
      }
    };
  }, [clearTimer]);

  /** Reading time while the learner says the line themselves. */
  const shadowHold = useCallback((hanzi: string) => {
    return 700 + Math.min(5000, [...hanzi].length * 260 * gapRef.current);
  }, []);

  /** The floor is held for the learner's own line in role-play. */
  const roleHold = useCallback((hanzi: string) => {
    return 900 + Math.min(6000, [...hanzi].length * 300 * gapRef.current);
  }, []);

  const advanceFrom = useCallback(
    (index: number) => {
      const next = index + 1;
      if (next >= turns.length) {
        stop();
        return;
      }
      playTurnRef.current(next);
    },
    [stop, turns.length],
  );

  const playTurn = useCallback(
    (index: number) => {
      const turn = turns[index];
      if (!turn) {
        stop();
        return;
      }
      indexRef.current = index;
      setActiveIndex(index);
      setAwaitingIndex(null);
      // One line at a time: stop whatever the previous step was doing before
      // deciding whether this turn is voiced, held, or silent.
      audioRef.current?.pause();

      // A learner's own line is a cue, not audio: hold the floor for them.
      if (roleRef.current !== "none" && turn.speaker === roleRef.current) {
        setAwaitingIndex(index);
        schedule(roleHold(turn.hanzi), () => {
          setAwaitingIndex(null);
          if (playingRef.current) advanceFrom(index);
        });
        return;
      }

      const audio = audioRef.current;
      if (!audio || !turn.audio) {
        /**
         * No recorded clip. Stay silent, show the line, and give it reading
         * time. A browser voice is not a substitute: the corpus is the audio,
         * and a missing clip is a missing clip.
         */
        schedule(MISSING_LINE_HOLD_MS, () => {
          if (playingRef.current) advanceFrom(index);
        });
        return;
      }

      audio.pause();
      audio.currentTime = 0;
      audio.src = turn.audio;
      audio.playbackRate = speedRef.current;
      void audio.play().catch(() => {
        // The file exists, so this is a refusal or a codec, not a missing
        // clip. Stop the scene and say so; do not narrate it instead.
        playingRef.current = false;
        setPlaying(false);
        setAwaitingIndex(null);
        setNotice("This browser could not start the recording. Press play to retry.");
      });
    },
    [advanceFrom, roleHold, schedule, stop, turns],
  );

  useEffect(() => {
    playTurnRef.current = playTurn;
  }, [playTurn]);

  const handleEnded = useCallback(() => {
    const finished = indexRef.current;
    if (finished === null) return;

    if (!playingRef.current) {
      // A single-line replay, not scene playback.
      setActiveIndex((current) => (current === finished ? null : current));
      return;
    }

    const turn = turns[finished];
    if (!turn) {
      stop();
      return;
    }
    const next = finished + 1;

    if (roleRef.current !== "none" && turns[next]?.speaker === roleRef.current) {
      // The other speaker just finished; hand the floor over after a beat.
      schedule(ROLE_HANDOVER_MS, () => {
        if (playingRef.current) playTurnRef.current(next);
      });
      return;
    }

    if (shadowRef.current) {
      setAwaitingIndex(finished);
      schedule(shadowHold(turn.hanzi), () => {
        setAwaitingIndex(null);
        if (playingRef.current) advanceFrom(finished);
      });
      return;
    }

    // A short breath between turns. Without it the scene sounds like a single
    // rushed paragraph.
    schedule(BETWEEN_TURNS_MS, () => {
      if (playingRef.current) advanceFrom(finished);
    });
  }, [advanceFrom, schedule, shadowHold, stop, turns]);

  const handleAudioError = useCallback(() => {
    // The resolver only hands out clips that exist, so this is a load or
    // decode failure. Report it; never substitute another voice.
    playingRef.current = false;
    setPlaying(false);
    setAwaitingIndex(null);
    setNotice("The recording for this line could not be loaded. Check the connection and try again.");
  }, []);

  const play = useCallback(
    (from: number) => {
      if (playable === 0) return;
      setRevealed(new Set<number>());
      setNotice(null);
      playingRef.current = true;
      setPlaying(true);
      playTurnRef.current(from);
    },
    [playable],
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
      playingRef.current = false;
      clearTimer();
      audioRef.current?.pause();
      setPlaying(false);
      setAwaitingIndex(null);
      setActiveIndex(resumeAt);
      return;
    }
    const from = activeIndex !== null && activeIndex < turns.length - 1 ? activeIndex : 0;
    play(from);
  }, [activeIndex, clearTimer, play, playing, turns.length]);

  const replayLine = useCallback(
    (index: number) => {
      const turn = turns[index];
      const audio = audioRef.current;
      if (!turn || !turn.audio || !audio) return;
      // Speak one line without entering scene-playback mode.
      playingRef.current = false;
      clearTimer();
      setPlaying(false);
      setAwaitingIndex(null);
      setNotice(null);
      audio.pause();
      audio.currentTime = 0;
      audio.src = turn.audio;
      audio.playbackRate = speedRef.current;
      setActiveIndex(index);
      void audio.play().catch(() => {
        setActiveIndex(null);
        setNotice("This browser could not start the recording. Press play to retry.");
      });
    },
    [clearTimer, turns],
  );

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

  const speakers = useMemo(() => {
    const labels = new Map<"A" | "B", string>();
    labels.set("A", "Speaker A");
    labels.set("B", "Speaker B");
    return labels;
  }, []);

  return (
    <section aria-labelledby="dialogue-heading" className="space-y-4">
      {/*
        One element, one line at a time. `src` is set imperatively when a turn
        starts: the first render has no source in either Node or the browser,
        so there is no hydration disagreement, and changing turns cannot leave
        two clips playing at once.
      */}
      <audio
        ref={audioRef}
        data-dialogue-audio=""
        preload="auto"
        onEnded={handleEnded}
        onError={handleAudioError}
        className="hidden"
      />

      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="dialogue-heading" className="text-xl font-semibold">
          Dialogue
        </h2>
        <p className="text-xs text-muted-foreground">{dialogue.setting}</p>
      </div>

      <p className="text-sm text-muted-foreground">
        {dialogue.title} · {dialogue.turns.length} turns ·{" "}
        <span className="tabular-nums">
          {playable} of {dialogue.turns.length}
        </span>{" "}
        lines recorded. Every line uses vocabulary from this unit or earlier.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={toggle}
          disabled={playable === 0}
          className="inline-flex items-center gap-1.5 rounded-chip bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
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
          disabled={playable === 0}
          className={cn(
            "rounded-chip border px-2.5 py-1 text-xs font-medium transition-colors",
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
              disabled={playable === 0}
              className={cn(
                "rounded-chip border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50",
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
          className="inline-flex items-center gap-1.5 rounded-chip border border-border px-3 py-2 text-sm font-medium transition-colors hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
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
                "rounded-chip border px-2 py-1 text-xs font-medium tabular-nums transition-colors",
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
                  "rounded-chip border px-2 py-1 text-xs font-medium tabular-nums transition-colors",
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
            "rounded-chip border px-2.5 py-1 text-xs font-medium transition-colors",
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
            "rounded-chip border px-2.5 py-1 text-xs font-medium transition-colors",
            showEnglish ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-accent",
          )}
        >
          English
        </button>
      </div>

      {shadow ? (
        <p className="rounded-chip border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          Shadowing: listen, then say the line out loud into the pause. The text of the line you are
          hearing stays hidden until the scene moves on, so your ears do the work.
        </p>
      ) : null}

      {role !== "none" ? (
        <p className="rounded-chip border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          Playing as {role}: your{" "}
          {dialogue.turns.filter((turn) => turn.speaker === role).length} lines are not voiced. You
          get a pause to say each one out loud; the other speaker is still voiced, so the scene keeps
          its rhythm.
        </p>
      ) : null}

      {notice ? (
        <p role="status" className="rounded-chip border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-warning">
          {notice}
        </p>
      ) : null}

      {playable === 0 ? (
        <p className="rounded-chip border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          No recorded audio exists for this dialogue yet, so the scene cannot play. Every line stays
          readable, and nothing is voiced by the browser.
        </p>
      ) : missing.length > 0 ? (
        <p className="rounded-chip border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          {missing.length === 1 ? "One line has" : `${missing.length} lines have`} no recording in
          the published corpus. {missing.length === 1 ? "It is" : "They are"} marked below and left
          silent — the text is the lesson, and no browser voice stands in for a clip.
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
                "flex gap-3 rounded-panel border p-3 transition-colors",
                isActive ? "border-primary bg-accent" : "border-border bg-card",
              )}
            >
              <span
                className={cn(
                  "mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                  isA
                    ? "bg-brand/10 text-brand"
                    : "bg-danger/10 text-danger",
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
                    {turn.audio ? null : (
                      <p className="mt-1 text-xs text-warning">
                        Recording not available for this line.
                      </p>
                    )}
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
                  className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-chip border border-border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <Eye className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => replayLine(index)}
                  disabled={!turn.audio}
                  aria-label={
                    turn.audio
                      ? `Play recorded line ${index + 1}: ${turn.hanzi}`
                      : `Recording not available for line ${index + 1}`
                  }
                  title={turn.audio ? undefined : "Recording not available"}
                  className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-chip border border-border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
                >
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
              <FeedbackFlag
                className="mt-0.5 shrink-0"
                iconOnly
                surface="unit"
                surfaceDetail={`dialogue · line ${index + 1}`}
                unitId={dialogue.unitId}
                exerciseId={`${dialogue.unitId}.${index}`}
                prompt={`${turn.hanzi}\n${turn.pinyin}\n${turn.en}`}
                answer=""
                expected={turn.en}
                label={`Flag line ${index + 1}`}
              />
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
        <p className="rounded-chip border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          {dialogue.notes}
        </p>
      ) : null}

      <p className="text-xs text-muted-foreground">
        Space plays or pauses. S toggles shadowing, P toggles pinyin, E toggles English.
      </p>
    </section>
  );
}
