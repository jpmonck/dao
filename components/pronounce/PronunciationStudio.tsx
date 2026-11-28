"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Mic, RotateCcw, Square, Volume2 } from "lucide-react";

import {
  describeResult,
  describeToneMiss,
  shapeOf,
  splitContour,
  toneName,
  verdictLabel,
  type PracticeWord,
} from "@/lib/pronunciation/coach";
import { extractPitchContour, normaliseContour, scoreSequence, templateAsSemitones, toSemitones } from "@/lib/pronunciation/tone-scorer";
import type { ToneNumber, ToneVerdict } from "@/lib/pronunciation/types";
import { cn } from "@/lib/utils";

export interface AttemptResult {
  overall: number;
  perSyllable: Array<{
    index: number;
    expectedTone: ToneNumber;
    score: number;
    verdict: ToneVerdict;
    contour: number[];
    feedback: string | null;
  }>;
  summary: string;
  note: string | null;
}

export interface WordAttempt {
  scores: number[];
  better: number;
}

export function PronunciationStudio({ words }: { words: PracticeWord[] }) {
  const [index, setIndex] = useState(0);
  const [recording, setRecording] = useState(false);
  const [analysing, setAnalysing] = useState(false);
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [supported, setSupported] = useState(true);
  const [attempts, setAttempts] = useState<Record<string, WordAttempt>>({});

  const word = words[index] ?? null;

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const contextRef = useRef<AudioContext | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    if (typeof window !== "undefined") {
      const mediaDevices = navigator.mediaDevices;
      const canRecord =
        Boolean(mediaDevices && typeof mediaDevices.getUserMedia === "function") &&
        typeof MediaRecorder !== "undefined" &&
        typeof AudioContext !== "undefined";
      setSupported(canRecord);
    }
    return () => {
      mountedRef.current = false;
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        try {
          recorder.stop();
        } catch {
          // Already torn down.
        }
      }
      recorderRef.current = null;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      void contextRef.current?.close().catch(() => undefined);
      contextRef.current = null;
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const speak = useCallback(
    (text: string, rate: number) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
      const synth = window.speechSynthesis;
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "zh-CN";
      utterance.rate = rate;
      const voice = synth.getVoices().find((candidate) => candidate.lang.toLowerCase().startsWith("zh"));
      if (voice) utterance.voice = voice;
      synth.speak(utterance);
    },
    [],
  );

  const analyse = useCallback(
    async (blob: Blob, target: PracticeWord) => {
      setAnalysing(true);
      setError(null);
      try {
        const buffer = await blob.arrayBuffer();
        const AudioCtor =
          (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext })
            .AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtor) {
          setError("This browser cannot decode audio for scoring.");
          return;
        }
        if (!contextRef.current) contextRef.current = new AudioCtor();
        const context = contextRef.current;
        const decoded = await context.decodeAudioData(buffer.slice(0));
        const samples = decoded.getChannelData(0);
        if (decoded.duration < 0.25) {
          setError("That was too short to score. Hold the button and say the whole word.");
          return;
        }

        const contour = extractPitchContour(samples, decoded.sampleRate);
        if (contour.hz.length < 8) {
          setError("No stable pitch was detected. Move closer to the microphone and try again in a quieter place.");
          return;
        }

        const semitones = toSemitones(contour.hz);
        const resampled = normaliseContour(semitones, Math.min(400, Math.max(60, semitones.length)));
        const sequence = scoreSequence(resampled, target.tones);
        const slices = splitContour(resampled, target.tones.length);

        const perSyllable = sequence.perSyllable.map((syllable) => {
          const slice = slices[syllable.index] ?? [];
          return {
            index: syllable.index,
            expectedTone: syllable.expectedTone,
            score: syllable.score,
            verdict: syllable.verdict,
            contour: slice,
            feedback:
              syllable.verdict === "wrong" ? describeToneMiss(slice, syllable.expectedTone) : null,
          };
        });

        if (!mountedRef.current) return;
        setResult({
          overall: sequence.overall,
          perSyllable,
          summary: describeResult(
            sequence.overall,
            perSyllable.map((syllable) => syllable.verdict),
          ),
          note:
            target.tones.length > 1
              ? "Split evenly across syllables from your own pitch contour, which loses phrase-final "
                + "declination and the speaker's pitch level. Word-level tone scoring is uncalibrated "
                + "(12.8% on 47 canonical words), so read this as a prompt to listen again, not a grade."
              : "Scored from your own pitch contour. This measures tone shape, not articulation.",
        });

        setAttempts((current) => {
          const previous = current[target.hanzi];
          const score = sequence.overall;
          return {
            ...current,
            [target.hanzi]: {
              scores: [...(previous?.scores ?? []), score].slice(-10),
              better: previous ? Math.max(previous.better, score) : score,
            },
          };
        });
      } catch {
        setError("The recording could not be decoded. Try again; if it keeps failing, use Chrome or Safari.");
      } finally {
        if (mountedRef.current) setAnalysing(false);
      }
    },
    [],
  );

  const startRecording = useCallback(async () => {
    if (!word || recording || analysing) return;
    if (typeof navigator === "undefined" || !navigator.mediaDevices) return;
    setResult(null);
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        chunksRef.current = [];
        streamRef.current?.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        if (mountedRef.current && blob.size > 0) void analyse(blob, word);
      };
      recorder.start();
      setRecording(true);
    } catch {
      setError("Microphone access was refused. The drill still works without it: listen, repeat, and check yourself.");
    }
  }, [analyse, analysing, recording, word]);

  const stopRecording = useCallback(() => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
    }
    recorderRef.current = null;
    setRecording(false);
  }, []);

  const next = useCallback(() => {
    setResult(null);
    setError(null);
    setIndex((current) => (current + 1) % Math.max(1, words.length));
  }, [words.length]);

  const stats = useMemo(() => {
    const values = Object.values(attempts).flatMap((entry) => entry.scores);
    if (values.length === 0) return null;
    const average = Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
    const best = Math.max(...Object.values(attempts).map((entry) => entry.better));
    return { attempts: values.length, average, best, words: Object.keys(attempts).length };
  }, [attempts]);

  if (words.length === 0) {
    return (
      <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
        No practice words are available for this band yet.
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Word {index + 1} of {words.length}
          {word ? ` · HSK ${word.band === 7 ? "7-9" : word.band}` : ""}
        </p>
        <button
          type="button"
          onClick={next}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm font-medium transition-colors hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          Next word
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {word ? (
        <section aria-labelledby="word-heading" className="rounded-2xl border border-border bg-card p-6">
          <h2 id="word-heading" className="sr-only">
            Practice word
          </h2>
          <div className="text-center">
            <p lang="zh-CN" className="text-5xl font-semibold tracking-tight">
              {word.hanzi}
            </p>
            <p className="mt-2 text-lg text-muted-foreground">{word.pinyin}</p>
            <p className="mt-1 text-sm text-muted-foreground">{word.gloss}</p>
            <p className="mt-2 text-xs text-muted-foreground">
              {word.tones.map((tone) => toneName(tone)).join(" + ")}
            </p>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => speak(word.hanzi, 0.85)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm font-medium transition-colors hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <Volume2 className="h-4 w-4" aria-hidden="true" />
              Hear it
            </button>
            <button
              type="button"
              onClick={() => speak(word.hanzi, 0.55)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm font-medium transition-colors hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <Volume2 className="h-4 w-4" aria-hidden="true" />
              Slower
            </button>

            {recording ? (
              <button
                type="button"
                onClick={stopRecording}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"
              >
                <Square className="h-4 w-4" aria-hidden="true" />
                Stop and score
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void startRecording()}
                disabled={!supported || analysing}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Mic className="h-4 w-4" aria-hidden="true" />
                {analysing ? "Scoring…" : "Record"}
              </button>
            )}
          </div>

          {!supported ? (
            <p className="mt-4 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
              This browser cannot record. Listen to the model, repeat aloud, and use the tone shapes below
              to check yourself.
            </p>
          ) : null}

          {error ? (
            <p
              role="alert"
              className="mt-4 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
            >
              {error}
            </p>
          ) : null}
        </section>
      ) : null}

      {result ? (
        <section aria-labelledby="result-heading" className="rounded-2xl border border-border bg-card p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="result-heading" className="text-lg font-semibold">
              Tone score
            </h2>
            <p className="text-2xl font-semibold tabular-nums">{result.overall}</p>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{result.summary}</p>

          <ul className="mt-4 space-y-3">
            {result.perSyllable.map((syllable) => (
              <li key={syllable.index} className="rounded-xl border border-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium">
                    Syllable {syllable.index + 1} · {toneName(syllable.expectedTone)} tone
                  </p>
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 text-[11px] font-medium",
                      syllable.verdict === "match"
                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
                        : syllable.verdict === "close"
                          ? "bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200"
                          : "bg-rose-100 text-rose-900 dark:bg-rose-950/60 dark:text-rose-200",
                    )}
                  >
                    {verdictLabel(syllable.verdict)} · {Number.isFinite(syllable.score) ? syllable.score : "–"}
                  </span>
                </div>
                <ContourCompare
                  expectedTone={syllable.expectedTone}
                  observed={syllable.contour}
                />
                {syllable.feedback ? (
                  <p className="mt-2 text-sm text-foreground/80">{syllable.feedback}</p>
                ) : null}
              </li>
            ))}
          </ul>

          {result.note ? <p className="mt-3 text-xs text-muted-foreground">{result.note}</p> : null}
        </section>
      ) : null}

      {stats ? (
        <section aria-label="Practice record" className="rounded-xl border border-border bg-muted/30 p-4">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Attempts", String(stats.attempts)],
              ["Average", String(stats.average)],
              ["Best", String(stats.best)],
              ["Words", String(stats.words)],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="text-lg font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-xs text-muted-foreground">
            Kept in this tab only. Nothing is uploaded; scoring runs in your browser.
          </p>
        </section>
      ) : null}
    </div>
  );
}

/**
 * Draws the learner's contour against the target shape.
 *
 * Both curves are normalised to their own range, so the picture shows shape
 * rather than absolute pitch: a quiet voice and a loud voice produce the same
 * line if the melody is the same.
 */
function ContourCompare({ expectedTone, observed }: { expectedTone: ToneNumber; observed: number[] }) {
  const width = 320;
  const height = 72;
  const pad = 6;

  const path = (values: number[]): string => {
    if (values.length === 0) return "";
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    return values
      .map((value, index) => {
        const x = pad + (index / Math.max(1, values.length - 1)) * (width - pad * 2);
        const y = pad + (1 - (value - min) / span) * (height - pad * 2);
        return `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(" ");
  };

  const target = templateAsSemitones(expectedTone);
  const observedPath = path(observed);
  const shape = shapeOf(observed);

  return (
    <div className="mt-2">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Your pitch contour against the ${toneName(expectedTone)} tone shape`}
        className="h-16 w-full"
      >
        <path d={path(target)} fill="none" stroke="currentColor" strokeWidth="2" className="text-muted-foreground/40" />
        {observedPath ? (
          <path d={observedPath} fill="none" stroke="currentColor" strokeWidth="2.5" className="text-primary" />
        ) : null}
      </svg>
      {observed.length > 0 ? (
        <p className="text-[11px] text-muted-foreground">
          Your contour moved {shape.range.toFixed(1)} semitones
          {shape.hasDip ? ", with a dip" : ""}.
        </p>
      ) : null}
    </div>
  );
}
