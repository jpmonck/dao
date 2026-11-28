'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';

import { recordPracticeAttempt } from '@/lib/drills/local-log';
import type { SpeakingPrompt } from '@/lib/drills/speaking';
import {
  SELF_CHECK,
  VERDICT_COPY,
  checkSpeaking,
  type SpeakingCheck,
} from '@/lib/drills/speaking';
import type { DictationCell } from '@/lib/drills/dictation-grade';

/**
 * Say it.
 *
 * The learner reads a line, the browser transcribes them, and the transcript is
 * aligned against the target. What this proves is intelligibility, not accent —
 * and the copy says so, because a website that claims to grade your tones is
 * lying to you and you will find out the first time you talk to a person.
 *
 * The recogniser is not available everywhere (it is Chromium-only, and it sends
 * the audio to the vendor's service), so the drill refuses to start rather than
 * half-working, and explains why.
 */

type Phase = 'ready' | 'listening' | 'checked';

interface SpeechRecognitionLike {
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

const PRIMARY =
  'inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50';
const SECONDARY =
  'inline-flex items-center justify-center rounded-md border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-secondary disabled:opacity-50';

export function SpeakingDrill({
  prompts,
  band,
  label,
}: {
  prompts: SpeakingPrompt[];
  band: number;
  label: string;
}) {
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>('ready');
  const [support, setSupport] = useState<'unknown' | 'ready' | 'missing'>('unknown');
  const [check, setCheck] = useState<SpeakingCheck | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [interim, setInterim] = useState('');
  const [selfCheck, setSelfCheck] = useState<string[]>([]);
  const [history, setHistory] = useState<{ verdict: SpeakingCheck['verdict'] }[]>([]);
  const [showPinyin, setShowPinyin] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const transcriptRef = useRef('');

  const current = prompts[index] ?? null;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const Constructor =
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
        .SpeechRecognition ??
      (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
    setSupport(Constructor ? 'ready' : 'missing');
  }, []);

  useEffect(() => {
    return () => {
      recognitionRef.current?.abort?.();
    };
  }, []);

  const stop = useCallback(() => {
    recognitionRef.current?.stop?.();
  }, []);

  const finish = useCallback(
    (transcript: string) => {
      if (!current) return;
      const result = checkSpeaking(current, transcript);
      setCheck(result);
      setPhase('checked');
      setInterim('');
      setHistory((previous) => [...previous, { verdict: result.verdict }]);
      recordPracticeAttempt({
        at: new Date().toISOString(),
        kind: 'speaking',
        band,
        correct: result.verdict === 'understood',
        point: 'intelligibility',
        exerciseId: current.id,
      });
    },
    [current, band],
  );

  const listen = useCallback(() => {
    if (!current) return;
    setError(null);
    setInterim('');
    setCheck(null);
    setSelfCheck([]);
    transcriptRef.current = '';

    const Constructor =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike })
        .SpeechRecognition ??
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike })
        .webkitSpeechRecognition;
    if (!Constructor) {
      setSupport('missing');
      return;
    }

    const recognition = new Constructor();
    recognition.lang = 'zh-CN';
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event: any) => {
      let finalText = '';
      let interimText = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const text = result[0]?.transcript ?? '';
        if (result.isFinal) finalText += text;
        else interimText += text;
      }
      if (finalText) transcriptRef.current += finalText;
      setInterim(interimText || finalText);
    };

    recognition.onerror = (event: any) => {
      const code = event?.error ?? 'unknown';
      if (code === 'no-speech') setError('Nothing was picked up. Check the microphone and try again.');
      else if (code === 'not-allowed' || code === 'service-not-allowed')
        setError('Microphone permission was refused. Allow it for this site, then try again.');
      else if (code === 'network') setError('The recogniser needs a network connection to transcribe.');
      else setError(`The recogniser stopped: ${code}.`);
      setPhase('ready');
    };

    recognition.onend = () => {
      const transcript = transcriptRef.current.trim();
      if (transcript) finish(transcript);
      else setPhase((value) => (value === 'listening' ? 'ready' : value));
    };

    recognitionRef.current = recognition;
    setPhase('listening');
    try {
      recognition.start();
    } catch {
      setError('The recogniser could not start. Reload the page and try again.');
      setPhase('ready');
    }
  }, [current, finish]);

  const next = useCallback(() => {
    setIndex((value) => Math.min(value + 1, prompts.length - 1));
    setCheck(null);
    setError(null);
    setSelfCheck([]);
    setPhase('ready');
  }, [prompts.length]);

  if (prompts.length === 0) {
    return (
      <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
        This band does not have short enough lines to speak yet. Choose a higher band.
      </p>
    );
  }

  const finished = index === prompts.length - 1 && phase === 'checked';

  return (
    <div className="rounded-xl border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {label} · line {index + 1} of {prompts.length}
        </p>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span>{current?.length ?? 0} characters</span>
          <button
            type="button"
            onClick={() => setShowPinyin((shown) => !shown)}
            aria-pressed={showPinyin}
            className="rounded-sm border border-border px-1.5 py-0.5 hover:bg-secondary"
          >
            {showPinyin ? 'Hide pinyin' : 'Show pinyin'}
          </button>
        </div>
      </div>

      {support === 'missing' && (
        <div className="border-b border-border bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <p className="font-medium">This browser cannot transcribe speech.</p>
          <p className="mt-1">
            The speech recogniser used here exists only in Chromium browsers (Chrome, Edge). Safari
            and Firefox do not offer it. It also sends your audio to the browser vendor to
            transcribe — nothing is sent to us, and nothing is stored. Until then, use the{' '}
            <Link href="/pronounce" className="underline underline-offset-4">
              pronunciation studio
            </Link>
            , which scores your pitch contour entirely in the browser.
          </p>
        </div>
      )}

      <div className="space-y-5 p-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Say this
          </p>
          <p lang="zh-CN" className="mt-1 text-2xl leading-loose">
            {current!.hanzi}
          </p>
          {showPinyin && <p className="text-sm text-muted-foreground">{current!.pinyin}</p>}
          <p className="mt-1 text-sm text-muted-foreground">{current!.en}</p>
        </div>

        {phase !== 'checked' && (
          <div className="flex flex-wrap items-center gap-2">
            {phase === 'listening' ? (
              <button type="button" onClick={stop} className={PRIMARY}>
                Stop and check
              </button>
            ) : (
              <button
                type="button"
                onClick={listen}
                className={PRIMARY}
                disabled={support !== 'ready'}
              >
                Record
              </button>
            )}
            {phase === 'listening' && (
              <span className="text-sm text-muted-foreground">
                {interim ? `Hearing: ${interim}` : 'Listening… speak normally.'}
              </span>
            )}
          </div>
        )}

        {error && (
          <p className="rounded-md border border-border bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            {error}
          </p>
        )}

        {phase === 'checked' && check && (
          <div className="space-y-4">
            <div>
              <p className="text-sm font-semibold">{VERDICT_COPY[check.verdict].label}</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                {VERDICT_COPY[check.verdict].note}
              </p>
            </div>

            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                The recogniser heard
              </p>
              <p lang="zh-CN" className="mt-1 text-lg leading-relaxed">
                {check.transcript || '—'}
              </p>
            </div>

            <Alignment cells={check.alignment.cells} />

            <div className="rounded-lg border border-border bg-background p-3">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                What a recogniser cannot judge — mark it yourself
              </p>
              <div className="mt-2 space-y-1.5">
                {SELF_CHECK.map((item) => (
                  <label key={item.id} className="flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={selfCheck.includes(item.id)}
                      onChange={(event) =>
                        setSelfCheck((previous) =>
                          event.target.checked
                            ? [...previous, item.id]
                            : previous.filter((id) => id !== item.id),
                        )
                      }
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                Your own answer, not a score. It goes in your practice log next to the
                recogniser&apos;s verdict so the two can be compared later.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {finished ? (
                <Link href="/drills" className={PRIMARY}>
                  Back to drills
                </Link>
              ) : (
                <button type="button" onClick={next} className={PRIMARY}>
                  Next line
                </button>
              )}
              <button type="button" onClick={listen} className={SECONDARY}>
                Say it again
              </button>
            </div>

            {history.length >= 3 && <Tally history={history} />}
          </div>
        )}
      </div>
    </div>
  );
}

function Tally({ history }: { history: { verdict: SpeakingCheck['verdict'] }[] }) {
  const understood = history.filter((entry) => entry.verdict === 'understood').length;
  return (
    <p className="text-xs text-muted-foreground">
      This session: {understood} of {history.length} lines understood by the recogniser.
    </p>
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
            cell.status === 'correct'
              ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
              : 'border-rose-500/60 bg-rose-500/10 text-rose-800 dark:text-rose-200';
          return (
            <div key={`${index}-${cell.target ?? cell.typed}`} className="text-center">
              <div className={`min-w-9 rounded-md border px-2 py-1 text-xl ${style}`}>
                {cell.target ?? cell.typed}
              </div>
              <div className="mt-0.5 text-[10px] leading-tight text-muted-foreground">
                {cell.status === 'correct' ? '✓' : (cell.typed ?? '—')}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
