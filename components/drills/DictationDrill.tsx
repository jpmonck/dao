'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';

import { FeedbackFlag } from '@/components/feedback/FeedbackFlag';
import { recordPracticeAttempt } from '@/lib/drills/local-log';
import type { DictationItem } from '@/lib/drills/dictation';
import {
  gradeDictation,
  listensNote,
  normaliseDraft,
  type DictationCell,
  type DictationResult,
} from '@/lib/drills/dictation-grade';

/**
 * Dictation, one line at a time.
 *
 * The learner hears a line, types it, and gets a character-by-character account
 * of what went wrong. The three error types are kept apart on purpose:
 *
 *   - missing / extra  → a memory or segmentation problem
 *   - wrong            → you heard something else
 *   - wrong but homophone → you heard it correctly and cannot spell it
 *
 * Collapsing them into one percentage is why dictation is usually useless as
 * feedback: 80% means nothing until you know which of those three you did.
 */

type Phase = 'listen' | 'graded';

const PRIMARY =
  'inline-flex items-center justify-center rounded-chip bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50';
const SECONDARY =
  'inline-flex items-center justify-center rounded-chip border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-secondary disabled:opacity-50';

export function DictationDrill({
  items,
  band,
  label,
}: {
  items: DictationItem[];
  band: number;
  label: string;
}) {
  const [index, setIndex] = useState(0);
  const [draft, setDraft] = useState('');
  const [phase, setPhase] = useState<Phase>('listen');
  const [result, setResult] = useState<DictationResult | null>(null);
  const [listens, setListens] = useState(0);
  const [voiceState, setVoiceState] = useState<'pending' | 'ready' | 'missing'>('pending');
  const [seen, setSeen] = useState<{ exact: boolean; score: number }[]>([]);

  const voiceRef = useRef<SpeechSynthesisVoice | null>(null);
  const voiceStateRef = useRef<'pending' | 'ready' | 'missing'>('pending');
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const current = items[index] ?? null;

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      voiceStateRef.current = 'missing';
      setVoiceState('missing');
      return;
    }
    const synth = window.speechSynthesis;
    const pick = () => {
      const mandarin = synth.getVoices().filter((voice) => voice.lang.toLowerCase().startsWith('zh'));
      voiceRef.current = mandarin[0] ?? null;
      const next = mandarin.length > 0 ? 'ready' : synth.getVoices().length > 0 ? 'missing' : 'pending';
      voiceStateRef.current = next;
      setVoiceState(next);
    };
    pick();
    synth.addEventListener?.('voiceschanged', pick);
    return () => {
      synth.removeEventListener?.('voiceschanged', pick);
      synth.cancel();
    };
  }, []);

  const speak = useCallback(
    (text: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      if (typeof SpeechSynthesisUtterance === 'undefined') return;
      const synth = window.speechSynthesis;
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'zh-CN';
      utterance.rate = 0.9;
      if (voiceRef.current) utterance.voice = voiceRef.current;
      synth.speak(utterance);
    },
    [],
  );

  const listen = useCallback(() => {
    if (!current) return;
    speak(current.hanzi);
    setListens((count) => count + 1);
  }, [current, speak]);

  // Read the line once when it appears. Replays are counted.
  const currentId = current?.id ?? null;
  useEffect(() => {
    if (!current || phase !== 'listen') return;
    speak(current.hanzi);
    setListens(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentId]);

  const check = useCallback(() => {
    if (!current || phase === 'graded') return;
    const graded = gradeDictation(current, draft);
    setResult(graded);
    setPhase('graded');
    setSeen((previous) => [...previous, { exact: graded.exact, score: graded.score }]);
    recordPracticeAttempt({
      at: new Date().toISOString(),
      kind: 'dictation',
      band,
      correct: graded.exact,
      point: 'dictation',
      exerciseId: current.id,
      characters: graded.total,
      charactersCorrect: graded.correct,
    });
  }, [current, draft, phase, band]);

  const next = useCallback(() => {
    setIndex((value) => Math.min(value + 1, items.length - 1));
    setDraft('');
    setResult(null);
    setPhase('listen');
    setListens(0);
  }, [items.length]);

  const summary = useMemo(() => {
    if (seen.length === 0) return null;
    const exact = seen.filter((entry) => entry.exact).length;
    const mean = seen.reduce((total, entry) => total + entry.score, 0) / seen.length;
    return { exact, count: seen.length, mean };
  }, [seen]);

  const finished = items.length > 0 && index === items.length - 1 && phase === 'graded';

  if (items.length === 0) {
    return (
      <p className="rounded-chip border border-border bg-card p-4 text-sm text-muted-foreground">
        This band does not have lines long enough to dictate yet. Choose a higher band.
      </p>
    );
  }

  return (
    <div className="rounded-panel border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {label} · line {index + 1} of {items.length}
        </p>
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          <span>Characters: {current?.length ?? 0}</span>
          <span>Heard: {listens}</span>
        </div>
      </div>

      {voiceState === 'missing' && (
        <p className="border-b border-border bg-warning/10 px-4 py-2 text-xs leading-relaxed text-warning">
          No Mandarin voice is installed in this browser, so nothing will play. Dictation cannot
          work without audio — on macOS add a Chinese voice under System Settings → Accessibility →
          Spoken Content.
        </p>
      )}

      <div className="space-y-4 p-4">
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={listen} className={PRIMARY}>
            {phase === 'listen' ? 'Play the line' : 'Play again'}
          </button>
          {phase === 'graded' && (
            <button type="button" onClick={() => speak(current!.hanzi)} className={SECONDARY}>
              Hear it once more
            </button>
          )}
        </div>

        <div>
          <label htmlFor="dictation-input" className="text-sm font-medium">
            {phase === 'listen' ? 'Type what you heard' : 'What you wrote'}
          </label>
          <textarea
            id="dictation-input"
            ref={inputRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                if (phase === 'listen') check();
                else next();
              }
            }}
            readOnly={phase === 'graded'}
            rows={3}
            autoFocus
            className="mt-1 w-full resize-none rounded-chip border border-border bg-background px-3 py-2 text-lg leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            placeholder="用中文写下来…"
            lang="zh-CN"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
          />
          <p className="mt-1 text-xs text-muted-foreground">
            Punctuation is not scored. Enter checks; Shift+Enter makes a new line.
          </p>
          <FeedbackFlag
            className="mt-1"
            surface="drill"
            surfaceDetail={`dictation · line ${index + 1}`}
            unitId={current!.unitId}
            exerciseId={current!.id}
            prompt={`${current!.hanzi}\n${current!.en}`}
            answer={draft}
            expected={current!.hanzi}
            label="Flag this line"
          />
        </div>

        {phase === 'listen' ? (
          <button
            type="button"
            onClick={check}
            disabled={normaliseDraft(draft).length === 0}
            className={PRIMARY}
          >
            Check
          </button>
        ) : (
          <div className="space-y-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                The line was
              </p>
              <p lang="zh-CN" className="mt-1 text-2xl leading-loose">
                {current!.hanzi}
              </p>
              <p className="text-sm text-muted-foreground">{current!.pinyin}</p>
              <p className="text-sm text-muted-foreground">{current!.en}</p>
            </div>

            <Alignment cells={result!.cells} />

            <div className="rounded-chip border border-border bg-background p-3">
              <p className="text-sm font-medium">
                {result!.correct} of {result!.total} characters right
                {result!.exact ? ' — the whole line' : ''}
              </p>
              <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                {result!.mistakes.length > 0 && (
                  <li>
                    {countOf(result!, 'missing') > 0 &&
                      `${countOf(result!, 'missing')} character${countOf(result!, 'missing') === 1 ? '' : 's'} missing. `}
                    {countOf(result!, 'wrong') > 0 &&
                      `${countOf(result!, 'wrong')} wrong. `}
                    {countOf(result!, 'extra') > 0 &&
                      `${countOf(result!, 'extra')} extra. `}
                  </li>
                )}
                {result!.homophones.length > 0 && (
                  <li className="text-warning">
                    {result!.homophones.length} wrong character
                    {result!.homophones.length === 1 ? '' : 's'} with the right sound (
                    {result!.homophones.map((cell) => `${cell.typed} for ${cell.target}`).join(', ')}
                    ) — you heard it, you just cannot spell it yet.
                  </li>
                )}
                {listensNote(listens) && <li>{listensNote(listens)}</li>}
              </ul>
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
              <button
                type="button"
                onClick={() => {
                  setPhase('listen');
                  setResult(null);
                  setDraft('');
                }}
                className={SECONDARY}
              >
                Try this one again
              </button>
            </div>

            {summary && summary.count >= 3 && (
              <p className="text-xs text-muted-foreground">
                This session: {summary.exact} of {summary.count} lines exactly right,{' '}
                {Math.round(summary.mean * 100)}% of characters on average.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function countOf(result: DictationResult, status: DictationCell['status']): number {
  return result.cells.filter((cell) => cell.status === status).length;
}

/** The line as the learner wrote it, with every cell marked. */
function Alignment({ cells }: { cells: DictationCell[] }) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        Character by character
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5" lang="zh-CN">
        {cells.map((cell, index) => {
          const style =
            cell.status === 'correct'
              ? 'border-success/50 bg-success/10 text-success'
              : cell.status === 'missing'
                ? 'border-dashed border-danger/60 bg-danger/5 text-danger'
                : cell.homophone
                  ? 'border-warning/60 bg-warning/10 text-warning'
                  : 'border-danger/60 bg-danger/10 text-danger';
          return (
            <div key={`${index}-${cell.target ?? cell.typed}`} className="text-center">
              <div className={`min-w-9 rounded-chip border px-2 py-1 text-xl ${style}`}>
                {cell.status === 'missing' ? (cell.target ?? '·') : (cell.typed ?? '·')}
              </div>
              <div className="mt-0.5 text-[10px] leading-tight text-muted-foreground">
                {cell.status === 'correct'
                  ? '✓'
                  : cell.status === 'missing'
                    ? 'missing'
                    : cell.homophone
                      ? 'sound ✓'
                      : `→ ${cell.target ?? ''}`}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
