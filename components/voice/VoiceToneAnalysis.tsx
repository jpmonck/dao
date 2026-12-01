'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, RotateCcw, Square, Volume2 } from 'lucide-react';

import { useLanguage } from '@/lib/i18n/language-context';
import {
  extractPitchContour,
  normaliseContour,
  scoreTone,
  templateAsSemitones,
  toSemitones,
} from '@/lib/pronunciation/tone-scorer';
import type { ToneNumber, ToneVerdict } from '@/lib/pronunciation/types';
import { hasSessionCookie } from '@/lib/supabase/session-cookie';
import { cn } from '@/lib/utils';

interface ToneTarget {
  tone: ToneNumber;
  hanzi: string;
  pinyin: string;
}

const FIRST_TARGET: ToneTarget = { tone: 1, hanzi: '妈', pinyin: 'mā' };

const TARGETS: ReadonlyArray<ToneTarget> = [
  FIRST_TARGET,
  { tone: 2, hanzi: '麻', pinyin: 'má' },
  { tone: 3, hanzi: '马', pinyin: 'mǎ' },
  { tone: 4, hanzi: '骂', pinyin: 'mà' },
];

interface ServerScore {
  accuracy: number | null;
  fluency: number | null;
  completeness: number | null;
}

interface AnalyzeResponse {
  accuracy?: unknown;
  fluency?: unknown;
  completeness?: unknown;
  error?: unknown;
}

type ServerOutcome =
  | { score: ServerScore }
  | { reason: string; signIn?: boolean };

interface Measurement {
  score: number;
  verdict: ToneVerdict;
  contour: number[];
  range: number;
  server: ServerScore | null;
  serverNote: string | null;
}

function finiteScore(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.round(value)
    : null;
}

function scoreText(value: number | null): string {
  return value === null ? '–' : String(value);
}

/**
 * Ask the server scorer only when an account exists. A signed-out learner is
 * not a failure: their take is measured on this device and never uploaded.
 *
 * The session cookie answers that question without downloading the account
 * library — this component is on `/features`, which should not carry ~250 kB
 * of client code to decide whether to POST ten seconds of audio. The endpoint
 * answers `401` anyway, so an expired cookie costs one rejected request, not a
 * wrong result.
 */
async function requestServerScore(
  blob: Blob,
  target: ToneTarget,
): Promise<ServerOutcome> {
  if (!hasSessionCookie()) return { signIn: true, reason: 'signed out' };

  try {
    const form = new FormData();
    form.append('audio', blob, 'take.webm');
    form.append('referenceText', target.hanzi);
    form.append('tones', String(target.tone));

    const response = await fetch('/api/pronunciation/analyze', {
      method: 'POST',
      body: form,
    });
    if (response.status === 401) return { signIn: true, reason: '401' };

    const data = (await response.json().catch(() => null)) as AnalyzeResponse | null;
    if (!response.ok || !data) {
      const message = typeof data?.error === 'string' ? data.error : `HTTP ${response.status}`;
      return { reason: message };
    }

    return {
      score: {
        accuracy: finiteScore(data.accuracy),
        fluency: finiteScore(data.fluency),
        completeness: finiteScore(data.completeness),
      },
    };
  } catch {
    return { reason: 'network' };
  }
}

function Contour({
  observed,
  expectedTone,
  label,
}: {
  observed: number[];
  expectedTone: ToneNumber;
  label: string;
}) {
  const width = 340;
  const height = 88;
  const pad = 8;

  const path = (values: number[]): string => {
    if (values.length === 0) return '';
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    return values
      .map((value, index) => {
        const x = pad + (index / Math.max(1, values.length - 1)) * (width - pad * 2);
        const y = pad + (1 - (value - min) / span) * (height - pad * 2);
        return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  };

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
      className="h-24 w-full"
    >
      <path
        d={path(templateAsSemitones(expectedTone))}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeDasharray="4 4"
        className="text-text-muted/50"
      />
      <path
        d={path(observed)}
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        className="text-brand"
      />
    </svg>
  );
}

export default function VoiceToneAnalysis() {
  const { t } = useLanguage();
  const [target, setTarget] = useState<ToneTarget>(FIRST_TARGET);
  const [phase, setPhase] = useState<'idle' | 'recording' | 'analysing'>('idle');
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [measurement, setMeasurement] = useState<Measurement | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [supported, setSupported] = useState(true);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const contextRef = useRef<AudioContext | null>(null);
  const timerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    if (typeof window !== 'undefined') {
      const mediaDevices = navigator.mediaDevices;
      setSupported(
        Boolean(mediaDevices && typeof mediaDevices.getUserMedia === 'function') &&
          typeof MediaRecorder !== 'undefined' &&
          typeof AudioContext !== 'undefined',
      );
    }
    return () => {
      mountedRef.current = false;
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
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
    };
  }, []);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  const measure = useCallback(
    async (blob: Blob, chosen: ToneTarget) => {
      setPhase('analysing');
      setErrorKey(null);
      try {
        const buffer = await blob.arrayBuffer();
        const AudioCtor =
          (window as unknown as {
            AudioContext?: typeof AudioContext;
            webkitAudioContext?: typeof AudioContext;
          }).AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtor) {
          setErrorKey('features.voice.decodeFailed');
          return;
        }
        if (!contextRef.current) contextRef.current = new AudioCtor();
        const decoded = await contextRef.current.decodeAudioData(buffer.slice(0));
        if (decoded.duration < 0.25) {
          setErrorKey('features.voice.tooShort');
          return;
        }

        const contour = extractPitchContour(
          decoded.getChannelData(0),
          decoded.sampleRate,
        );
        if (contour.hz.length < 8) {
          setErrorKey('features.voice.noPitch');
          return;
        }
        const semitones = toSemitones(contour.hz);
        if (semitones.length < 8) {
          setErrorKey('features.voice.noPitch');
          return;
        }

        const scored = scoreTone(semitones, chosen.tone);
        if (!Number.isFinite(scored.distance)) {
          setErrorKey('features.voice.noPitch');
          return;
        }

        if (!mountedRef.current) return;
        setMeasurement({
          score: scored.score,
          verdict: scored.verdict,
          contour: normaliseContour(semitones, 80),
          range: Math.max(...semitones) - Math.min(...semitones),
          server: null,
          serverNote: null,
        });

        const outcome = await requestServerScore(blob, chosen);
        if (!mountedRef.current) return;
        if ('score' in outcome) {
          setMeasurement((current) =>
            current ? { ...current, server: outcome.score } : current,
          );
        } else {
          setMeasurement((current) =>
            current
              ? {
                  ...current,
                  serverNote: outcome.signIn
                    ? t('features.voice.serverSignIn')
                    : t('features.voice.serverUnavailable').replace(
                        '{reason}',
                        outcome.reason,
                      ),
                }
              : current,
          );
        }
      } catch {
        setErrorKey('features.voice.decodeFailed');
      } finally {
        if (mountedRef.current) setPhase('idle');
      }
    },
    [t],
  );

  const stopRecording = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    recorderRef.current = null;
    setPhase('idle');
  }, []);

  const startRecording = useCallback(async () => {
    if (phase !== 'idle' || !supported) return;
    setErrorKey(null);
    setMeasurement(null);
    setAudioUrl(null);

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
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        chunksRef.current = [];
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        if (!mountedRef.current || blob.size === 0) {
          if (mountedRef.current) setPhase('idle');
          return;
        }
        setAudioUrl(URL.createObjectURL(blob));
        void measure(blob, target);
      };

      recorder.start();
      setPhase('recording');
      // One syllable does not need more than this; a stuck button should not
      // hold the microphone open.
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        if (recorder.state !== 'inactive') recorder.stop();
      }, 8_000);
    } catch {
      setErrorKey('features.voice.refused');
      setPhase('idle');
    }
  }, [measure, phase, supported, target]);

  const replay = useCallback(() => {
    if (!audioUrl) return;
    const audio = new Audio(audioUrl);
    void audio.play().catch(() => undefined);
  }, [audioUrl]);

  const verdictKey =
    measurement?.verdict === 'match'
      ? 'features.voice.verdict.match'
      : measurement?.verdict === 'close'
        ? 'features.voice.verdict.close'
        : 'features.voice.verdict.wrong';

  return (
    <section aria-labelledby="voice-heading" className="space-y-5">
      <div>
        <h2 id="voice-heading" className="text-xl font-semibold text-text">
          {t('features.tab.voice')}
        </h2>
        <p className="mt-1 max-w-prose text-sm leading-relaxed text-text-muted">
          {t('features.voice.intro')}
        </p>
      </div>

      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-text-muted">
          {t('features.voice.targetLabel')}
        </p>
        <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label={t('features.voice.targetLabel')}>
          {TARGETS.map((entry) => (
            <button
              key={entry.tone}
              type="button"
              aria-pressed={target.tone === entry.tone}
              disabled={phase !== 'idle'}
              onClick={() => setTarget(entry)}
              className={cn(
                'rounded-chip border px-3 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60',
                target.tone === entry.tone
                  ? 'border-transparent bg-brand text-brand-contrast'
                  : 'border-border bg-surface text-text hover:bg-accent',
              )}
            >
              <span lang="zh-CN" className="text-lg font-semibold">
                {entry.hanzi}
              </span>
              <span className="ml-2 text-sm">{entry.pinyin}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-panel border border-border bg-surface p-5">
        <div className="text-center">
          <p lang="zh-CN" className="text-5xl font-semibold tracking-tight text-text">
            {target.hanzi}
          </p>
          <p className="mt-1 text-lg text-text-muted">{target.pinyin}</p>
          <p className="mt-1 text-xs text-text-muted">{t('features.voice.say')}</p>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {phase === 'recording' ? (
            <button
              type="button"
              onClick={stopRecording}
              className="inline-flex items-center gap-1.5 rounded-chip bg-danger px-4 py-2 text-sm font-medium text-on-danger transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
            >
              <Square className="h-4 w-4" aria-hidden="true" />
              {t('features.voice.stop')}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void startRecording()}
              disabled={!supported || phase === 'analysing'}
              className="inline-flex items-center gap-1.5 rounded-chip bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Mic className="h-4 w-4" aria-hidden="true" />
              {phase === 'analysing'
                ? t('features.voice.analysing')
                : t('features.voice.record')}
            </button>
          )}
          {audioUrl ? (
            <button
              type="button"
              onClick={replay}
              className="inline-flex items-center gap-1.5 rounded-chip border border-border bg-surface px-3 py-2 text-sm font-medium text-text transition-colors hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <Volume2 className="h-4 w-4" aria-hidden="true" />
              {t('features.voice.play')}
            </button>
          ) : null}
        </div>

        {!supported ? (
          <p className="mt-4 rounded-chip border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-warning">
            {t('features.voice.unsupported')}
          </p>
        ) : null}

        {errorKey ? (
          <p
            role="alert"
            className="mt-4 rounded-chip border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger"
          >
            {t(errorKey)}
          </p>
        ) : null}

        {phase === 'recording' ? (
          <p
            role="status"
            className="mt-3 text-center text-xs text-danger motion-safe:animate-pulse"
          >
            {t('features.voice.recording')}
          </p>
        ) : null}
      </div>

      {measurement ? (
        <section
          aria-labelledby="voice-result-heading"
          className="rounded-panel border border-border bg-surface p-5"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 id="voice-result-heading" className="text-lg font-semibold text-text">
              {t('features.voice.deviceScoreLabel')}
            </h3>
            <p className="text-3xl font-semibold tabular-nums text-text">
              {scoreText(measurement.score)}
            </p>
          </div>
          <p className="mt-1 text-sm text-text-muted">
            {t('features.voice.verdictLabel')}: {t(verdictKey)}
          </p>
          <p className="text-xs text-text-muted">
            {t('features.voice.range').replace(
              '{n}',
              measurement.range.toFixed(1),
            )}
          </p>

          <Contour
            observed={measurement.contour}
            expectedTone={target.tone}
            label={`${target.hanzi} ${target.pinyin}: ${t(verdictKey)}`}
          />

          <p className="mt-2 text-xs text-text-muted">
            {t('features.voice.deviceNote')}
          </p>

          {measurement.server ? (
            <dl className="mt-4 grid grid-cols-3 gap-2 rounded-panel border border-border p-3">
              <div>
                <dt className="text-xs text-text-muted">
                  {t('features.voice.accuracy')}
                </dt>
                <dd className="text-lg font-semibold tabular-nums text-text">
                  {scoreText(measurement.server.accuracy)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-text-muted">
                  {t('features.voice.fluency')}
                </dt>
                <dd className="text-lg font-semibold tabular-nums text-text">
                  {scoreText(measurement.server.fluency)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-text-muted">
                  {t('features.voice.completeness')}
                </dt>
                <dd className="text-lg font-semibold tabular-nums text-text">
                  {scoreText(measurement.server.completeness)}
                </dd>
              </div>
            </dl>
          ) : null}

          {measurement.serverNote ? (
            <p className="mt-3 text-xs text-text-muted">{measurement.serverNote}</p>
          ) : null}

          <p className="mt-3 text-xs text-text-muted">
            {t('features.voice.scoreUnits')}
          </p>
          <p className="mt-1 text-xs text-text-muted">
            {t('features.voice.privacy')}
          </p>

          <button
            type="button"
            onClick={() => {
              setMeasurement(null);
              setErrorKey(null);
              setAudioUrl(null);
            }}
            className="mt-4 inline-flex items-center gap-1.5 rounded-chip border border-border px-3 py-1.5 text-sm font-medium text-text transition-colors hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            {t('features.voice.record')}
          </button>
        </section>
      ) : null}
    </section>
  );
}
