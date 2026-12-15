"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";

import { FeedbackFlag } from "@/components/feedback/FeedbackFlag";
import { readPracticeLog, recordPracticeAttempt } from "@/lib/drills/local-log";
import type { DictationCell } from "@/lib/drills/dictation-grade";
import { recordSpeakingAttempt } from "@/lib/speaking/attempts";
import { correctionsFor } from "@/lib/speaking/corrections";
import { SPEAKING_CONVERSATION_POINT } from "@/lib/speaking/constants";
import type { LoopCheck } from "@/lib/speaking/evaluate";
import { speakingProgress, type SpeakingProgress } from "@/lib/speaking/progress";
import {
  latencyLine,
  latencySummary,
  readLatencySamples,
  recordLatencySample,
} from "@/lib/speaking/latency";
import { readSpeakingRepair, saveSpeakingRepair } from "@/lib/speaking/repair";
import type { TurnTiming } from "@/lib/speaking/stream";
import {
  scoreLoop,
  verdictLabel,
  type LoopScorecard,
  type SpokenOutcome,
  type SpeakingRepair,
} from "@/lib/speaking/score";
import {
  appendSpeakingSession,
  readSpeakingSessions,
  recurringCharacters,
  sessionFromScorecard,
  type RecurringCharacter,
} from "@/lib/speaking/session-log";
import type { AppTurn, SpeakingExchange, SpeakingPlan } from "@/lib/speaking/types";

/**
 * The loop's browser half.
 *
 * It captures speech with the same `SpeechRecognition` path the read-aloud
 * drill uses, falls back to typing when the browser has no recogniser, and
 * records only the *first* spoken answer to each exchange. Retries are shown and
 * graded in the room, but they never reach the log — otherwise "understood on
 * the fourth try" would clear a milestone that asks for no repetition.
 *
 * Typed answers are graded for content and deliberately not logged: typing is a
 * rehearsal of the reply, not evidence that a listener understood you.
 */

const PRIMARY =
  "inline-flex items-center justify-center rounded-chip bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50";
const SECONDARY =
  "inline-flex items-center justify-center rounded-chip border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-secondary disabled:opacity-50";

type Phase = "ask" | "sending" | "responded" | "done";
type Support = "unknown" | "ready" | "missing";
type Mode = "speak" | "type";

interface RecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: any) => void) | null;
  onerror: ((event: any) => void) | null;
  onend: (() => void) | null;
}

type RecognitionConstructor = new () => RecognitionLike;

function recognitionConstructor(): RecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const scope = window as unknown as {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

function speak(text: string): void {
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "zh-CN";
  utterance.rate = 0.82;
  window.speechSynthesis.speak(utterance);
}

interface TurnPayload {
  evaluation: LoopCheck;
  turn: AppTurn;
  model: { configured: boolean; used: boolean; note: string | null };
  /** Present on the streamed `final` frame and on the JSON shape. */
  timing?: TurnTiming;
}

interface OutcomeState {
  check: LoopCheck;
  typed: boolean;
  attempt: number;
}

export function SpeakingLoop({
  plan,
  band,
  seed,
  position,
  unitId,
  bandLabel,
  modelConfigured,
}: {
  plan: SpeakingPlan;
  band: number;
  seed: number;
  /**
   * The learner's unit index in this band, when the page knew it. Sent with every
   * turn so the server rebuilds the same plan; `exchangeId` below is the check
   * that it did.
   */
  position: number | null;
  /**
   * The unit the position came from, carried into the next-loop links. Without
   * it the first loop opens near the learner and every loop after it goes back
   * to the start of the band, because `unit` was dropped from the href.
   */
  unitId: string | null;
  bandLabel: string;
  modelConfigured: boolean;
}) {
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>("ask");
  const [listening, setListening] = useState(false);
  const [support, setSupport] = useState<Support>("unknown");
  const [mode, setMode] = useState<Mode>("speak");
  const [draft, setDraft] = useState("");
  const [interim, setInterim] = useState("");
  const [check, setCheck] = useState<LoopCheck | null>(null);
  const [typedCheck, setTypedCheck] = useState(false);
  const [turn, setTurn] = useState<AppTurn | null>(null);
  const [model, setModel] = useState<TurnPayload["model"] | null>(null);
  const [attempts, setAttempts] = useState<Record<string, number>>({});
  const [outcomes, setOutcomes] = useState<Record<string, OutcomeState>>({});
  const [error, setError] = useState<string | null>(null);
  const [showPrompt, setShowPrompt] = useState(false);
  const [scorecard, setScorecard] = useState<LoopScorecard | null>(null);
  const [progress, setProgress] = useState<SpeakingProgress | null>(null);
  const [lastRepair, setLastRepair] = useState<SpeakingRepair | null>(null);
  /**
   * Characters that have failed in two or more loops. Empty on the server and on
   * a first loop, which is correct: a pattern needs a second session.
   */
  const [recurring, setRecurring] = useState<RecurringCharacter[]>([]);
  /** Null until the repair has been written; then whether storage kept it. */
  const [repairSaved, setRepairSaved] = useState<boolean | null>(null);
  /** True between the grade arriving and the first character of a model reply. */
  const [awaitingReply, setAwaitingReply] = useState(false);
  /** The measured first-token p95 line, or null until this device has samples. */
  const [latency, setLatency] = useState<string | null>(null);

  const recognitionRef = useRef<RecognitionLike | null>(null);
  const transcriptRef = useRef("");
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const exchange: SpeakingExchange | null = plan.exchanges[index] ?? null;
  const attempt = exchange ? attempts[exchange.id] ?? 0 : 0;
  const isRepair = phase === "responded" && turn !== null && turn.next === index;
  const showInput = phase === "ask" || phase === "sending" || isRepair;

  const playLine = useCallback((src: string | null, text: string | null) => {
    if (typeof window === "undefined") return;
    if (src) {
      audioRef.current?.pause();
      const element = new Audio(src);
      audioRef.current = element;
      void element.play().catch(() => {
        if (text) speak(text);
      });
      return;
    }
    if (text) speak(text);
  }, []);

  useEffect(() => {
    setSupport(recognitionConstructor() ? "ready" : "missing");
    setLastRepair(readSpeakingRepair());
    setRecurring(recurringCharacters(readSpeakingSessions()));
    // Latency is read on mount, never during SSR: the samples live in this
    // device's storage, and rendering them server-side would either be empty
    // for everyone or a hydration mismatch.
    setLatency(latencyLine(latencySummary(readLatencySamples())));
    setProgress(speakingProgress(readPracticeLog()));
  }, []);

  useEffect(() => {
    if (support === "missing") setMode("type");
  }, [support]);

  useEffect(() => {
    if (!exchange) return;
    setShowPrompt(false);
    setError(null);
    setInterim("");
    const timer = window.setTimeout(() => {
      playLine(exchange.promptAudio, exchange.promptHanzi);
    }, 400);
    return () => {
      window.clearTimeout(timer);
      audioRef.current?.pause();
      window.speechSynthesis?.cancel();
    };
    // Only a new exchange should play a new prompt; `playLine` is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exchange?.id]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.abort?.();
      audioRef.current?.pause();
      if (typeof window !== "undefined") window.speechSynthesis?.cancel();
    };
  }, []);

  const goTo = useCallback((next: number) => {
    setIndex(next);
    setPhase("ask");
    setCheck(null);
    setTypedCheck(false);
    setTurn(null);
    setModel(null);
    setError(null);
    setInterim("");
    setDraft("");
    setListening(false);
    setShowPrompt(false);
  }, []);

  const submit = useCallback(
    async (text: string, typed: boolean) => {
      if (!exchange || phase === "sending" || phase === "done") return;
      const nextAttempt = (attempts[exchange.id] ?? 0) + 1;
      setPhase("sending");
      setError(null);
      setInterim("");

      /**
       * All of the bookkeeping, run exactly once per turn: the practice log, the
       * attempt record, the outcome that becomes the scorecard. Split out
       * because a streamed turn delivers the grade and the reply separately, and
       * recording an attempt twice would double-count a first answer.
       */
      let settled = false;
      let played = false;
      const say = (next: AppTurn) => {
        if (played) return;
        played = true;
        playLine(next.audio, next.hanzi);
      };

      const settle = (
        evaluation: LoopCheck,
        next: AppTurn,
        nextModel: TurnPayload["model"],
      ) => {
        setTurn(next);
        setModel(nextModel);
        setAwaitingReply(false);
        if (settled) return;
        settled = true;
        setAttempts((previous) => ({ ...previous, [exchange.id]: nextAttempt }));
        setCheck(evaluation);
        setTypedCheck(typed);
        setPhase("responded");
        setDraft("");

        if (nextAttempt === 1) {
          const outcome: OutcomeState = {
            check: evaluation,
            typed,
            attempt: nextAttempt,
          };
          setOutcomes((previous) => ({ ...previous, [exchange.id]: outcome }));

          // A typed answer and an empty transcript are not speaking evidence.
          if (!typed && evaluation.verdict !== "empty") {
            const log = recordPracticeAttempt({
              at: new Date().toISOString(),
              kind: "speaking",
              band,
              correct: evaluation.verdict === "understood",
              point: SPEAKING_CONVERSATION_POINT,
              exerciseId: exchange.id,
            });
            setProgress(speakingProgress(log));
          }
        }

        // The attempt record is separate from the practice log: the log uses only
        // first answers as evidence, but a teacher can review any attempt the
        // learner actually made, including a typed rehearsal (labelled as such).
        if (evaluation.verdict !== "empty") {
          recordSpeakingAttempt({
            at: new Date().toISOString(),
            band,
            unitId: exchange.unitId,
            exchangeId: exchange.id,
            source: "loop",
            sceneTitle: exchange.sceneTitle,
            promptHanzi: exchange.promptHanzi,
            promptPinyin: exchange.promptPinyin,
            promptEn: exchange.promptEn,
            promptAudio: exchange.promptAudio,
            targetHanzi: exchange.expectedHanzi,
            targetPinyin: exchange.expectedPinyin,
            targetEn: exchange.expectedEn,
            targetAudio: exchange.expectedAudio,
            transcript: evaluation.transcript,
            verdict: evaluation.verdict,
            typed,
            failedCharacters: evaluation.failedCharacters,
            failedTones: evaluation.failedTones,
          });
        }
      };

      const rememberTiming = (timing: TurnPayload["timing"]) => {
        if (!timing) return;
        const write = recordLatencySample({
          at: new Date().toISOString(),
          firstTokenMs: timing.firstTokenMs,
          totalMs: timing.totalMs,
          source: timing.source,
        });
        setLatency(latencyLine(latencySummary(write.samples)));
      };

      let response: Response;
      try {
        response = await fetch("/api/speaking/turn", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            // Ask for the streamed shape. A server or proxy that answers with
            // JSON anyway is handled below, so this is a preference, not a
            // requirement.
            accept: "text/event-stream",
          },
          body: JSON.stringify({
            band,
            seed,
            index,
            // The server rebuilds the plan to grade against; these two make a
            // disagreement impossible to grade silently. The position picks the
            // ordering, and the id proves the exercise at `index` is the one on
            // screen — without them a stale page could be marked against another
            // unit's sentence and the learner would be told they mispronounced
            // words they never said.
            ...(position === null ? {} : { position }),
            exchangeId: exchange.id,
            attempt: nextAttempt,
            transcript: text,
            typed,
          }),
        });
      } catch {
        setError("The server could not be reached. Nothing was recorded; try again.");
        setPhase("ask");
        return;
      }

      if (response.status === 409) {
        // The page's plan and the server's disagree about what is at this index —
        // a deploy landed between the two. Retrying would ask the same stale
        // question forever, so the only recovery is the fresh plan.
        setError("This loop changed since the page loaded. Loading it again.");
        window.location.reload();
        return;
      }

      const streamed = (response.headers.get("content-type") ?? "").includes(
        "text/event-stream",
      );

      if (!response.ok) {
        let message = `The server answered ${response.status}.`;
        try {
          const failure = (await response.json()) as { error?: string };
          if (failure.error) message = failure.error;
        } catch {
          // Keep the status line.
        }
        setError(message);
        setPhase("ask");
        return;
      }

      if (streamed && response.body) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            let boundary = buffer.indexOf("\n\n");
            while (boundary >= 0) {
              const frame = buffer.slice(0, boundary);
              buffer = buffer.slice(boundary + 2);
              boundary = buffer.indexOf("\n\n");
              if (!frame.trim()) continue;

              let name = "message";
              let data = "";
              for (const line of frame.split("\n")) {
                if (line.startsWith("event:")) name = line.slice(6).trim();
                else if (line.startsWith("data:")) data += line.slice(5).trim();
              }
              if (!data) continue;

              let payload: any;
              try {
                payload = JSON.parse(data);
              } catch {
                continue;
              }

              if (name === "grade") {
                settle(payload.evaluation, payload.turn, payload.model);
                // An authored line is already the answer; a model line follows.
                if (payload.turn.hanzi) say(payload.turn);
                else setAwaitingReply(true);
              } else if (name === "delta") {
                setAwaitingReply(false);
                const piece = typeof payload.text === "string" ? payload.text : "";
                if (piece) {
                  setTurn((previous) =>
                    previous
                      ? {
                          ...previous,
                          hanzi: `${previous.hanzi ?? ""}${piece}`,
                          pinyin: null,
                          audio: null,
                        }
                      : previous,
                  );
                }
              } else if (name === "retract") {
                // Characters reached the screen and then failed the vocabulary
                // check. Replace them with the authored line and say why.
                setTurn(payload.turn);
                setModel((previous) =>
                  previous ? { ...previous, note: payload.note, used: false } : previous,
                );
                say(payload.turn);
              } else if (name === "final") {
                // The grade frame already recorded everything; this one carries
                // the finished line and the timing.
                setAwaitingReply(false);
                setTurn(payload.turn);
                setModel(payload.model);
                say(payload.turn);
                rememberTiming(payload.timing);
              } else if (name === "error") {
                setError(payload.error ?? "This loop changed; reload the page.");
                setPhase("ask");
              }
            }
          }
        } catch {
          setError("The reply stopped part-way. Nothing further was recorded.");
          setPhase("ask");
          return;
        }
        return;
      }

      // Fallback: the JSON shape, unchanged.
      let data: TurnPayload | { error?: string };
      try {
        data = (await response.json()) as TurnPayload | { error?: string };
      } catch {
        setError(`The server answered ${response.status} with nothing readable.`);
        setPhase("ask");
        return;
      }

      if (!("evaluation" in data)) {
        setError(("error" in data && data.error) || `The server answered ${response.status}.`);
        setPhase("ask");
        return;
      }

      const payload = data as TurnPayload;
      settle(payload.evaluation, payload.turn, payload.model);
      say(payload.turn);
      rememberTiming(payload.timing);
    },
    [attempts, band, exchange, index, phase, playLine, position, seed],
  );

  const listen = useCallback(() => {
    if (!exchange) return;
    const Constructor = recognitionConstructor();
    if (!Constructor) {
      setSupport("missing");
      setMode("type");
      setError("This browser has no speech recogniser. Type the answer instead.");
      return;
    }

    setError(null);
    setInterim("");
    transcriptRef.current = "";
    let failed = false;

    const recognition = new Constructor();
    recognition.lang = "zh-CN";
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event: any) => {
      let finalText = "";
      let interimText = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const text = result[0]?.transcript ?? "";
        if (result.isFinal) finalText += text;
        else interimText += text;
      }
      if (finalText) transcriptRef.current += finalText;
      setInterim(interimText || finalText);
    };

    recognition.onerror = (event: any) => {
      failed = true;
      const code = event?.error ?? "unknown";
      if (code === "no-speech") {
        setError("Nothing was picked up. Check the microphone, or type the answer.");
      } else if (code === "not-allowed" || code === "service-not-allowed") {
        setError("Microphone permission was refused. Allow it for this site, or type the answer.");
      } else if (code === "network") {
        setError("The recogniser needs a network connection. Try again, or type the answer.");
      } else if (code === "aborted") {
        // The user stopped it; no message.
      } else {
        setError(`The recogniser stopped: ${code}. Typing the answer still works.`);
      }
    };

    recognition.onend = () => {
      setListening(false);
      const transcript = transcriptRef.current.trim();
      if (transcript) void submit(transcript, false);
      else if (!failed) {
        setError("Nothing reached the recogniser. Try again, or type the answer.");
      }
    };

    recognitionRef.current = recognition;
    setListening(true);
    try {
      recognition.start();
    } catch {
      setListening(false);
      setError("The recogniser could not start. Type the answer instead.");
    }
  }, [exchange, submit]);

  const stopListening = useCallback(() => {
    recognitionRef.current?.stop?.();
  }, []);

  const finish = useCallback(() => {
    const spoken: SpokenOutcome[] = [];
    for (const entry of plan.exchanges) {
      const outcome = outcomes[entry.id];
      if (!outcome) continue;
      spoken.push({
        exchangeId: entry.id,
        unitId: entry.unitId,
        promptHanzi: entry.promptHanzi,
        promptPinyin: entry.promptPinyin,
        expectedHanzi: entry.expectedHanzi,
        expectedPinyin: entry.expectedPinyin,
        expectedEn: entry.expectedEn,
        verdict: outcome.check.verdict,
        transcript: outcome.check.transcript,
        attempt: outcome.attempt,
        typed: outcome.typed,
        failedCharacters: outcome.check.failedCharacters,
        failedTones: outcome.check.failedTones,
      });
    }

    const card = scoreLoop({ exchanges: plan.exchanges, outcomes: spoken });
    setScorecard(card);
    // The session record is written whether or not the loop passed: a pattern
    // is only visible if the bad loops are kept too. Appending is idempotent on
    // the loop's timestamp, so a double invocation cannot invent one.
    const history = appendSpeakingSession(sessionFromScorecard(card, { band, seed }));
    setRecurring(recurringCharacters(history.sessions));
    if (card.repair) {
      const write = saveSpeakingRepair(card.repair);
      setLastRepair(card.repair);
      setRepairSaved(write.saved);
    }
    setProgress(speakingProgress(readPracticeLog()));
    setPhase("done");
  }, [outcomes, plan.exchanges]);

  if (plan.exchanges.length === 0) {
    return (
      <p className="rounded-chip border border-border bg-card p-4 text-sm text-muted-foreground">
        This band does not have a dialogue with usable short lines yet. Choose another band.
      </p>
    );
  }

  if (!exchange) return null;

  return (
    <div className="space-y-4">
      {lastRepair && index === 0 && phase === "ask" && (
        <aside className="rounded-chip border border-primary/30 bg-primary/5 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Repair from last time
          </p>
          <p lang="zh-CN" className="mt-1 text-xl leading-relaxed">
            {lastRepair.hanzi}
          </p>
          <p className="text-sm text-muted-foreground">{lastRepair.pinyin}</p>
          <p className="mt-1 text-sm text-muted-foreground">{lastRepair.en}</p>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{lastRepair.why}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              className={SECONDARY}
              onClick={() => playLine(null, lastRepair.hanzi)}
            >
              Hear it
            </button>
          </div>
        </aside>
      )}

      {recurring.length > 0 && phase !== "done" && (
        <RecurringNote recurring={recurring} />
      )}

      <div className="rounded-panel border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {bandLabel} ·{" "}
            {phase === "done"
              ? "loop complete"
              : `exchange ${index + 1} of ${plan.exchanges.length}`}{" "}
            · {exchange.sceneTitle}
          </p>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>{attempt > 0 ? `attempt ${attempt + (isRepair ? 1 : 0)}` : "first attempt"}</span>
            {phase !== "done" && (
              <button
                type="button"
                onClick={() => setShowPrompt((shown) => !shown)}
                aria-pressed={showPrompt}
                className="rounded-chip border border-border px-2 py-1 hover:bg-secondary"
              >
                {showPrompt ? "Hide line" : "Show line"}
              </button>
            )}
          </div>
        </div>

        {phase === "done" && scorecard ? (
          <Scorecard
            card={scorecard}
            band={band}
            seed={seed}
            unitId={unitId}
            bandLabel={bandLabel}
            progress={progress}
            repairSaved={repairSaved}
            recurring={recurring}
          />
        ) : (
          <div className="space-y-5 p-4">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  The app says
                </p>
                <button
                  type="button"
                  className={SECONDARY}
                  onClick={() => playLine(exchange.promptAudio, exchange.promptHanzi)}
                >
                  Play again
                </button>
              </div>
              {showPrompt ? (
                <>
                  <p lang="zh-CN" className="mt-1 text-2xl leading-loose">
                    {exchange.promptHanzi}
                  </p>
                  <p className="text-sm text-muted-foreground">{exchange.promptPinyin}</p>
                </>
              ) : (
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                  Listen, then answer. The line stays hidden until you have tried it — revealing it
                  turns this exchange into reading rather than listening.
                </p>
              )}
              <p className="mt-1 text-sm text-muted-foreground">{exchange.promptEn}</p>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                Scene: {exchange.sceneSetting}
              </p>
              <FeedbackFlag
                className="mt-1"
                surface="speaking"
                surfaceDetail={`${bandLabel} · exchange ${index + 1}`}
                unitId={exchange.unitId}
                exchangeId={exchange.id}
                prompt={`${exchange.promptHanzi}\n${exchange.promptEn}`}
                answer={check?.transcript ?? draft}
                expected={exchange.expectedHanzi}
                label="Flag this exchange"
              />
            </div>

            {check && turn && (
              <div className="space-y-3" aria-live="polite">
                <div>
                  <p className="text-sm font-semibold">{verdictLabel(check.verdict)}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    {check.verdict === "understood"
                      ? typedCheck
                        ? "Your answer matches what the scene accepts. Typed answers are checked for words, not sound."
                        : "The recogniser resolved your answer into words the scene accepts. A listener probably would too."
                      : check.verdict === "partial"
                        ? typedCheck
                          ? "Part of the answer matched. The marked characters are where it differed."
                          : "Part of the answer landed. The marked characters are where it broke down."
                        : check.verdict === "unclear"
                          ? typedCheck
                            ? "That answer does not match what the scene accepts. Check the words and try once more."
                            : "The recogniser heard a different answer. Try the same line once more, slower, or type it to check the words."
                          : "Nothing reached the recogniser. That is a microphone result, not a language result, and it is not recorded as a wrong answer."}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    {check.transcript
                      ? typedCheck
                        ? "You typed"
                        : "The recogniser heard"
                      : "The recogniser heard nothing"}
                  </p>
                  {check.transcript && (
                    <p lang="zh-CN" className="mt-1 text-lg leading-relaxed">
                      {check.transcript}
                    </p>
                  )}
                </div>

                <Corrections check={check} />

                {check.transcript && check.matchedBy === "accept" && (
                  <Alignment cells={check.alignment.cells} />
                )}
                {check.transcript && check.matchedBy === "yes-no" && (
                  <AcceptedAnswer>
                    A bare yes or no is a complete answer here — 「{check.transcript}」 counts
                    without the whole line, so no character grid is needed.
                  </AcceptedAnswer>
                )}
                {check.transcript && check.matchedBy === "name" && (
                  <AcceptedAnswer>
                    Any name works after {exchange.acceptPrefix ?? "我叫"}; the opening matched, so
                    「{check.transcript}」 is accepted as it stands.
                  </AcceptedAnswer>
                )}
                {check.transcript && check.matchedBy === "pinyin" && (
                  <AcceptedAnswer>
                    Checked as pinyin against the authored line. The character grid is only shown
                    for answers heard or typed in Chinese characters.
                  </AcceptedAnswer>
                )}

                {turn.hanzi && (
                  <div className="rounded-chip border border-border bg-background p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        {model?.used
                          ? "The model replies"
                          : modelConfigured
                            ? "The app replies · authored branch"
                            : "The app replies · no model, authored branch"}
                      </p>
                      <div className="flex items-center gap-2">
                        {model?.used && (
                          <span className="rounded-chip border border-success/40 bg-success/10 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-success">
                            model · vocabulary-checked
                          </span>
                        )}
                        <button
                          type="button"
                          className="rounded-chip border border-border px-2 py-0.5 text-xs hover:bg-secondary"
                          onClick={() => playLine(turn.audio, turn.hanzi)}
                        >
                          Play
                        </button>
                      </div>
                    </div>
                    <p lang="zh-CN" className="mt-1 text-xl leading-relaxed">
                      {turn.hanzi}
                    </p>
                    {turn.pinyin && <p className="text-sm text-muted-foreground">{turn.pinyin}</p>}
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{turn.en}</p>
                    {model?.note && !model.used && model.configured && (
                      <p className="mt-2 rounded-chip border border-warning/40 bg-warning/10 px-2 py-1.5 text-[11px] leading-relaxed text-warning">
                        {model.note}
                      </p>
                    )}
                  </div>
                )}

                {awaitingReply && !turn.hanzi && (
                  <div className="rounded-chip border border-dashed border-border bg-background p-3">
                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      The app replies
                    </p>
                    {/* The grade is already on screen above; only the line is
                        still arriving, and saying so beats a blank card. */}
                    <p className="mt-1 text-sm text-muted-foreground" role="status">
                      Writing the reply…
                    </p>
                  </div>
                )}

                {turn.showModel && (
                  <div className="rounded-chip border border-border bg-background p-3">
                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      What the scene expected
                    </p>
                    <p lang="zh-CN" className="mt-1 text-lg leading-relaxed">
                      {exchange.expectedHanzi}
                    </p>
                    <p className="text-sm text-muted-foreground">{exchange.expectedPinyin}</p>
                    <p className="text-xs text-muted-foreground">{exchange.expectedEn}</p>
                  </div>
                )}

                {/* The measured first-response p95 for this device, so the exit
                    gate's number is visible rather than asserted in a doc. */}
                {latency && (
                  <p className="text-[11px] leading-relaxed text-muted-foreground">{latency}</p>
                )}
              </div>
            )}

            {error && (
              <p className="rounded-chip border border-border bg-warning/10 px-3 py-2 text-xs leading-relaxed text-warning">
                {error}
              </p>
            )}

            {showInput && (
              <div className="space-y-3">
                {support === "missing" && (
                  <div className="rounded-chip border border-border bg-warning/10 px-3 py-2 text-xs leading-relaxed text-warning">
                    <p className="font-medium">This browser has no speech recogniser.</p>
                    <p className="mt-1">
                      The loop works by typing instead: the reply is checked for its words, not its
                      sound. Typed exchanges are rehearsed and are not recorded as speaking
                      evidence. Chrome and Edge have the recogniser; Safari and Firefox do not.
                    </p>
                  </div>
                )}

                {phase === "sending" ? (
                  <p className="text-sm text-muted-foreground">Checking what you said…</p>
                ) : mode === "speak" && support !== "missing" ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {listening ? (
                      <button type="button" onClick={stopListening} className={PRIMARY}>
                        Stop and check
                      </button>
                    ) : (
                      <button type="button" onClick={listen} className={PRIMARY}>
                        {attempt > 0 ? "Try the line again" : "Speak your answer"}
                      </button>
                    )}
                    {listening && (
                      <span className="text-sm text-muted-foreground">
                        {interim ? `Hearing: ${interim}` : "Listening… speak normally."}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (listening) stopListening();
                        setMode("type");
                      }}
                      className={SECONDARY}
                    >
                      Type instead
                    </button>
                  </div>
                ) : (
                  <form
                    className="space-y-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const value = draft.trim();
                      if (!value) {
                        setError("Type what you said first, in Chinese or pinyin.");
                        return;
                      }
                      void submit(value, true);
                    }}
                  >
                    <label
                      htmlFor="typed-answer"
                      className="block text-xs font-medium uppercase tracking-wide text-muted-foreground"
                    >
                      Type what you said — Chinese or pinyin
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <input
                        id="typed-answer"
                        value={draft}
                        onChange={(event) => setDraft(event.target.value)}
                        lang="zh-CN"
                        autoComplete="off"
                        spellCheck={false}
                        placeholder="我是学生 / wo shi xue sheng"
                        className="min-w-0 flex-1 rounded-chip border border-border bg-background px-3 py-2 text-base"
                      />
                      <button type="submit" className={PRIMARY}>
                        Check typed answer
                      </button>
                      {support === "ready" && (
                        <button
                          type="button"
                          className={SECONDARY}
                          onClick={() => setMode("speak")}
                        >
                          Speak instead
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] leading-relaxed text-muted-foreground">
                      Typed answers are rehearsal: the words are checked, but the run is not saved
                      as speaking evidence and cannot count toward the speaking milestone.
                    </p>
                  </form>
                )}
              </div>
            )}

            {phase === "responded" && turn && turn.next !== null && turn.next !== index && (
              <button type="button" onClick={() => goTo(turn.next!)} className={PRIMARY}>
                Continue to the next line
              </button>
            )}

            {phase === "responded" && turn && turn.next === null && (
              <button type="button" onClick={finish} className={PRIMARY}>
                See the scorecard
              </button>
            )}
          </div>
        )}
      </div>

      {progress && phase !== "done" && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          {progress.understood} of {progress.required} distinct prompts understood on the first
          attempt.{" "}
          {progress.passed
            ? "The conversation path of the speaking milestone is satisfied."
            : progress.missing > 0
              ? `${progress.missing} more distinct ${progress.missing === 1 ? "prompt" : "prompts"} before the milestone can be judged. Only spoken first answers count.`
              : "The twelve prompts are in the log, but the rate is below the pass bar. Re-trying does not raise it; a later spoken loop replaces the answer."}
        </p>
      )}
    </div>
  );
}

/**
 * At most two corrections, so "say it again" has an order of work.
 *
 * The full character-by-character marking stays below this; the two here are
 * the first of those, named rather than merely highlighted.
 */
function Corrections({ check }: { check: LoopCheck }) {
  const result = correctionsFor(check);
  if (result.items.length === 0) return null;

  return (
    <div className="rounded-chip border border-border bg-background p-3">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {result.items.length === 1 ? "One thing to fix" : "Two things to fix"}
      </p>
      <ul className="mt-1.5 space-y-1.5">
        {result.items.map((item) => (
          <li
            key={`${item.position}-${item.hanzi}`}
            className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm"
          >
            <span lang="zh-CN" className="text-lg leading-none">
              {item.hanzi}
            </span>
            {item.tone !== null && (
              <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                tone {item.tone}
              </span>
            )}
            <span className="text-xs leading-relaxed text-muted-foreground">{item.note}</span>
          </li>
        ))}
      </ul>
      {result.more > 0 && (
        <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
          {result.more} more {result.more === 1 ? "character is" : "characters are"} marked below.
        </p>
      )}
      <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
        A recogniser hears words, not pitch: the tone is where to listen next, not proof the tone was
        wrong.
      </p>
    </div>
  );
}

function AcceptedAnswer({ children }: { children: ReactNode }) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        Why no character grid
      </p>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{children}</p>
    </div>
  );
}

function Alignment({ cells }: { cells: DictationCell[] }) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        What landed, character by character
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5" lang="zh-CN">
        {cells.map((cell, index) => {
          const style =
            cell.status === "correct"
              ? "border-success/50 bg-success/10 text-success"
              : "border-danger/60 bg-danger/10 text-danger";
          return (
            <div key={`${index}-${cell.target ?? cell.typed}`} className="text-center">
              <div className={`min-w-9 rounded-chip border px-2 py-1 text-xl ${style}`}>
                {cell.target ?? cell.typed}
              </div>
              <div className="mt-0.5 text-[10px] leading-tight text-muted-foreground">
                {cell.status === "correct" ? "✓" : (cell.typed ?? "—")}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Scorecard({
  card,
  band,
  seed,
  unitId,
  bandLabel,
  progress,
  repairSaved,
  recurring,
}: {
  card: LoopScorecard;
  band: number;
  seed: number;
  unitId: string | null;
  bandLabel: string;
  progress: SpeakingProgress | null;
  repairSaved: boolean | null;
  recurring: RecurringCharacter[];
}) {
  const typedOnly = card.spoken === false;

  return (
    <div className="space-y-5 p-4" aria-live="polite">
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {bandLabel} · this loop
        </p>
        <p className="mt-1 text-lg font-semibold">{card.headline}</p>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{card.detail}</p>
      </div>

      {typedOnly && (
        <div className="rounded-chip border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-relaxed text-warning">
          Nothing was spoken in this run. It is a rehearsal: no speaking evidence was recorded, and
          the milestone did not move.
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Understood" value={card.understood} />
        <Stat label="Partly" value={card.partial} />
        <Stat label="Not understood" value={card.unclear} />
        <Stat label="Nothing heard" value={card.empty} />
      </div>

      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Line by line
        </p>
        <ul className="mt-2 space-y-2">
          {card.lines.map((line) => (
            <li key={line.exchangeId} className="rounded-chip border border-border bg-background p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p lang="zh-CN" className="text-base">
                  {line.expectedHanzi}
                </p>
                <span
                  className={
                    line.verdict === "understood"
                      ? "text-xs font-medium text-success"
                      : line.verdict === "empty"
                        ? "text-xs font-medium text-muted-foreground"
                        : "text-xs font-medium text-danger"
                  }
                >
                  {verdictLabel(line.verdict)}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">{line.expectedPinyin}</p>
              <p className="text-xs text-muted-foreground">{line.expectedEn}</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {line.transcript ? `Heard: 「${line.transcript}」` : "Heard: nothing."}
                {line.typed ? " · typed, not recorded" : " · spoken"}
              </p>
              {line.failedCharacters.length > 0 && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Did not land:{" "}
                  <span lang="zh-CN" className="text-foreground">
                    {line.failedCharacters.map((entry) => entry.char).join("")}
                  </span>
                </p>
              )}
            </li>
          ))}
        </ul>
      </div>

      {recurring.length > 0 && <RecurringNote recurring={recurring} />}

      {card.toneNote && (
        <p className="rounded-chip border border-border bg-background px-3 py-2 text-xs leading-relaxed text-muted-foreground">
          {card.toneNote}
        </p>
      )}

      {card.repair ? (
        <div className="rounded-chip border border-primary/30 bg-primary/5 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            One repair for next time
          </p>
          <p lang="zh-CN" className="mt-1 text-xl leading-relaxed">
            {card.repair.hanzi}
          </p>
          <p className="text-sm text-muted-foreground">{card.repair.pinyin}</p>
          <p className="text-xs text-muted-foreground">{card.repair.en}</p>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{card.repair.why}</p>
          <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
            {repairSaved === false
              ? "This browser refused to keep the repair — storage is full or blocked. It is on this screen only, so the next visit will not start from it."
              : "Saved in this browser. The next visit to this page puts it above the new loop as a warm-up."}
          </p>
        </div>
      ) : (
        <p className="text-xs leading-relaxed text-muted-foreground">
          No language repair was left: every line you answered was either understood, or nothing
          reached the recogniser (a microphone result, not a language one).
        </p>
      )}

      {progress && (
        <div className="rounded-chip border border-border bg-background p-3">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Progress toward the speaking milestone
          </p>
          <p className="mt-1 text-sm leading-relaxed">
            {progress.understood} of {progress.required} distinct prompts understood on the first
            attempt.{" "}
            {progress.passed
              ? "The conversation path of the milestone is satisfied."
              : progress.missing > 0
                ? `${progress.missing} more distinct ${progress.missing === 1 ? "prompt" : "prompts"} before it can be judged. Three loops of four prompts, unseen, is the sample.`
                : "The twelve prompts are recorded, but the rate is below the pass bar."}
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
            Latest answer per prompt wins; only the first spoken answer in a loop is written. This is
            a proxy for the milestone&apos;s eight-minute unscripted roleplay, and the evidence record
            says so.
          </p>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Link
          href={`/speaking?band=${band}&seed=${seed + 1}${unitId ? `&unit=${unitId}` : ""}`}
          className={PRIMARY}
        >
          New scene set
        </Link>
        <Link
          href={`/speaking?band=${band}&seed=${seed}${unitId ? `&unit=${unitId}` : ""}`}
          className={SECONDARY}
        >
          Repeat this set
        </Link>
        <Link href="/progress#atlas-heading" className={SECONDARY}>
          See where you stand
        </Link>
        <Link href="/tutors/review" className={SECONDARY}>
          Teacher review sheet
        </Link>
      </div>
    </div>
  );
}

/**
 * The characters that keep not landing.
 *
 * Deliberately not evidence and deliberately not a tone verdict: it counts the
 * loops a character failed in, which is a reason to practise the line again,
 * not a claim that the learner cannot say it.
 */
function RecurringNote({ recurring }: { recurring: RecurringCharacter[] }) {
  return (
    <div className="rounded-chip border border-border bg-background p-3">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        Characters that keep not landing
      </p>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
        {recurring.map((entry) => (
          <li key={entry.hanzi} className="flex items-baseline gap-1.5">
            <Link
              href={`/characters/${encodeURIComponent(entry.hanzi)}`}
              className="rounded-chip underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span lang="zh-CN" className="text-xl leading-none">
                {entry.hanzi}
              </span>
            </Link>
            <span className="text-[11px] leading-relaxed text-muted-foreground">
              missed in {entry.sessions} loops
              {entry.tones.length > 0
                ? ` · ${entry.tones.length === 1 ? `tone ${entry.tones[0]}` : `tones ${entry.tones.join(", ")}`}`
                : ""}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
        Each character opens its own page. Counted from the loops completed in this browser, and
        only on lines you spoke: the recogniser did not transcribe these characters. It hears
        words, not pitch, so the tones are where to listen next rather than a verdict. This is a
        plan for the next loop, not speaking evidence — the milestone reads your spoken answers,
        not this list.
      </p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-chip border border-border bg-background px-3 py-2">
      <p className="text-lg font-semibold">{value}</p>
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
    </div>
  );
}
