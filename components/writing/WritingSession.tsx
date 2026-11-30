'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import { WritingCanvas } from '@/components/practice/modes/WritingCanvas';
import {
  SESSION_SIZE,
  bandProgress,
  overallProgress,
  readWritingProgress,
  recordWritingAttempt,
  saveWritingProgress,
  selectSession,
  type WritingItem,
  type WritingProgress,
} from '@/lib/writing/curriculum';

/**
 * A writing session over the syllabus's handwriting list.
 *
 * Progress lives in this browser, because practice works without an account.
 * Nothing here needs the radical browser: the queue comes from the 1,200
 * characters the HSK list requires by hand, in band and frequency order.
 */

interface WritingSessionProps {
  items: WritingItem[];
}

const BAND_LABELS: Record<number, string> = {
  1: 'HSK 1',
  2: 'HSK 2',
  3: 'HSK 3',
  4: 'HSK 4',
  5: 'HSK 5',
  6: 'HSK 6',
  7: 'HSK 7–9',
};

export function WritingSession({ items }: WritingSessionProps) {
  const [progress, setProgress] = useState<WritingProgress>({});
  const [session, setSession] = useState<WritingItem[]>([]);
  const [index, setIndex] = useState(0);
  const [resolved, setResolved] = useState(0);
  const [answered, setAnswered] = useState(false);
  const [restored, setRestored] = useState(false);
  const [storageFailed, setStorageFailed] = useState(false);

  const start = useCallback(
    (current: WritingProgress) => {
      const next = selectSession(items, current, Date.now(), SESSION_SIZE);
      setSession(next);
      setIndex(0);
      setResolved(0);
      setAnswered(false);
    },
    [items],
  );

  // Read storage after mount: the server cannot know what is in the browser,
  // and rendering a queue from it during SSR would desynchronise hydration.
  useEffect(() => {
    const stored = readWritingProgress();
    setProgress(stored);
    setRestored(true);
    start(stored);
  }, [start]);

  const handleAnswer = useCallback(
    (correct: boolean) => {
      const current = session[index];
      setAnswered(true);
      if (!current) return;
      const next = recordWritingAttempt(current.hanzi, correct, progress);
      // A refused write must not be presented as a kept one. The session still
      // advances in memory, but the header says this browser did not keep it.
      if (!saveWritingProgress(next)) setStorageFailed(true);
      setProgress(next);
      setResolved((count) => count + 1);
    },
    [index, progress, session],
  );

  const advance = useCallback(() => {
    setIndex((current) => current + 1);
    setAnswered(false);
  }, []);

  const current = session[index];
  const overall = useMemo(() => overallProgress(items, progress), [items, progress]);
  const band = current ? bandProgress(items, progress, current.band) : null;
  const finished = restored && session.length > 0 && index >= session.length;
  const empty = restored && session.length === 0;

  if (!restored) {
    return <p className="text-sm text-muted-foreground">Loading your writing queue…</p>;
  }

  if (empty) {
    return (
      <div className="rounded-panel border border-border bg-card p-6 text-sm text-muted-foreground">
        <p className="font-medium text-foreground">Nothing to write right now.</p>
        <p className="mt-1">
          All {overall.total} characters in the handwriting list are learned and none are due. They come back on a
          spaced schedule; write something else in the meantime.
        </p>
      </div>
    );
  }

  if (finished) {
    return (
      <div className="rounded-panel border border-border bg-card p-6 text-sm text-muted-foreground">
        <p className="font-medium text-foreground">Session complete: {session.length} characters.</p>
        <p className="mt-1">
          {overall.learned} of {overall.total} in the handwriting list are learned. Learned characters return after two
          days, then five, then twelve.
        </p>
        <button
          onClick={() => start(progress)}
          className="mt-3 rounded-chip bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
        >
          Start another session
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold">Handwriting</h2>
          <p className="text-xs text-muted-foreground">
            {band && current
              ? `${BAND_LABELS[current.band] ?? `Band ${current.band}`} · ${band.learned} of ${band.total} learned`
              : ''}
            {` · ${overall.learned} of ${overall.total} overall`}
          </p>
        </div>
        <p className="text-xs text-muted-foreground">
          {index + 1} of {session.length} this session
        </p>
      </header>

      <div className="h-1 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-primary transition-colors"
          style={{ width: `${session.length === 0 ? 0 : (index / session.length) * 100}%` }}
        />
      </div>

      {current && (
        <WritingCanvas
          key={`${current.hanzi}-${index}`}
          character={current.hanzi}
          pinyin={current.pinyin}
          meaning={current.gloss || undefined}
          onAnswer={handleAnswer}
        />
      )}

      {storageFailed && (
        <p role="alert" className="rounded-chip bg-danger/10 px-3 py-2 text-xs text-danger">
          This browser refused to store the last attempt. It counts for this session only
          and will not be here after a reload.
        </p>
      )}

      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          {resolved} attempted · {session.length - index} left
        </p>
        <button
          onClick={advance}
          disabled={!answered}
          className="rounded-chip border border-border px-4 py-2 text-sm font-medium hover:bg-muted disabled:opacity-40"
        >
          Next character
        </button>
      </div>
    </div>
  );
}