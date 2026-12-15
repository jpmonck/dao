'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';

import { recordMockExamCompletion } from '@/lib/atlas/evidence';
import { FeedbackFlag } from '@/components/feedback/FeedbackFlag';
import { describeFailure } from '@/lib/net/transport';
import {
  attemptById,
  attemptFromGrade,
  readAttempts,
  recordAttempt,
  type ExamAttempt,
} from '@/lib/exam/attempts';
import type { ExamGrade } from '@/lib/exam/grade';
import { SECTION_REMEDY } from '@/lib/exam/score';
import {
  answerItem,
  clearSession,
  createSession,
  elapse,
  finishSection,
  markSubmitted,
  readSession,
  remainingTotal,
  sessionFor,
  withItemIndex,
  writeSession,
  type ExamSession,
} from '@/lib/exam/session';
import type { ClientPaper, ClientPaperItem } from '@/lib/exam/types';

const PRIMARY =
  'inline-flex items-center justify-center rounded-chip bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50';
const SECONDARY =
  'inline-flex items-center justify-center rounded-chip border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-secondary';

type View = 'loading' | 'intro' | 'running' | 'grading' | 'result';

function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safe / 60);
  return `${minutes}:${String(safe % 60).padStart(2, '0')}`;
}

function percent(share: number): string {
  return `${Math.round(share * 100)}%`;
}

function chosenOption(given: string, options: string[]): string {
  const index = Number(given);
  return Number.isInteger(index) && options[index] !== undefined ? options[index]! : given;
}

const SECTION_NAME: Record<ExamAttempt["items"][number]["section"], string> = {
  listening: "Listening",
  reading: "Reading",
  writing: "Writing",
};

function itemLabel(item: ExamAttempt["items"][number]): string {
  const number = Number(item.id.split(".").pop());
  const position = Number.isFinite(number) && number > 0 ? String(number) : "";
  return `${SECTION_NAME[item.section]} · question ${position}`.trim();
}

function currentItemOf(paper: ClientPaper, session: ExamSession): ClientPaperItem | null {
  const index = Math.min(session.sectionIndex, paper.sections.length - 1);
  const section = paper.sections[index];
  if (!section) return null;
  return section.items[Math.min(session.itemIndex, section.items.length - 1)] ?? null;
}

/**
 * One fixed paper, timed and resumable.
 *
 * The client never receives an answer key. When the sitting ends it posts the
 * paper id and the responses to `/api/exam/[paperId]/grade`, which recomposes
 * the same deterministic paper and marks it. The browser stores the attempt,
 * the readiness sample and the session in `dao.*` localStorage.
 */
export function ExamRunner({ paper }: { paper: ClientPaper }) {
  const [session, setSession] = useState<ExamSession | null>(null);
  const [attempt, setAttempt] = useState<ExamAttempt | null>(null);
  const [view, setView] = useState<View>('loading');
  const [error, setError] = useState<string | null>(null);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [confirmingFinish, setConfirmingFinish] = useState(false);

  const submittingRef = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playedRef = useRef<Set<string>>(new Set());

  const submit = useCallback(
    async (target: ExamSession) => {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setError(null);
      setView('grading');
      try {
        const response = await fetch(`/api/exam/${paper.id}/grade`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ paperId: paper.id, responses: target.answers }),
        });
        if (!response.ok) {
          // The service answered, so this is not a transport failure. The
          // attempt is already in `dao.exam.session.v1`, so the retry below
          // re-posts the same answers without re-sitting the paper.
          setError(describeFailure('exam-marking', null));
          return;
        }
        const grade = (await response.json()) as ExamGrade;
        const finishedAt = Date.now();
        const record = attemptFromGrade({ paper, session: target, grade, finishedAt });
        recordAttempt(record);
        recordMockExamCompletion({
          attemptId: record.id,
          paperId: record.paperId,
          band: record.band,
          points: record.score.points,
          maxPoints: record.score.maxPoints,
          share: record.score.share,
          passed: record.score.passed,
          seconds: record.seconds,
          at: record.finishedAt,
        });
        const done = markSubmitted(target);
        setSession(done);
        setAttempt(record);
        setView('result');
      } catch (cause) {
        // The sitting (answers, clocks) was written to localStorage after every
        // change and is not cleared here, so a failed mark keeps the paper for
        // a retry. Say that, and never the transport's own words.
        setError(describeFailure('exam-marking', cause));
        setView('grading');
      } finally {
        submittingRef.current = false;
      }
    },
    [paper],
  );

  // Resume from localStorage exactly once. A stored session is charged for the
  // wall-clock time the tab was gone; it is never restarted with a fresh clock.
  useEffect(() => {
    const stored = sessionFor(readSession(), paper.id);
    if (!stored) {
      setView('intro');
      return;
    }
    const resumed = elapse(stored, Date.now());
    setSession(resumed);
    if (resumed.phase === 'submitted') {
      const saved = attemptById(readAttempts(), resumed.attemptId);
      if (saved) {
        setAttempt(saved);
        setView('result');
      } else {
        clearSession();
        setSession(null);
        setView('intro');
      }
      return;
    }
    if (resumed.phase === 'finished') {
      void submit(resumed);
      return;
    }
    setView('running');
  }, [paper.id, submit]);

  // Persist the sitting after every change, including the answer text.
  useEffect(() => {
    if (session) writeSession(session);
  }, [session]);

  // The clock. It reads wall-clock time on every tick, so a background tab and
  // a reload are charged the same way.
  useEffect(() => {
    if (view !== 'running') return;
    const timer = window.setInterval(() => {
      setSession((previous) => {
        if (!previous || previous.phase !== 'running') return previous;
        return elapse(previous, Date.now());
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [view]);

  const currentItem = session ? currentItemOf(paper, session) : null;
  const currentSection = session
    ? paper.sections[Math.min(session.sectionIndex, paper.sections.length - 1)]
    : null;

  const play = useCallback((src: string, id: string, force: boolean) => {
    if (!force && playedRef.current.has(id)) return;
    playedRef.current.add(id);
    try {
      audioRef.current?.pause();
      const audio = new Audio(src);
      audioRef.current = audio;
      void audio.play().catch(() => setAudioBlocked(true));
    } catch {
      setAudioBlocked(true);
    }
  }, []);

  // Listening plays once when the item appears. Dictation may be replayed: the
  // writing section is a spelling task, not a memory-of-one-hearing task.
  useEffect(() => {
    setAudioBlocked(false);
    if (view !== 'running' || !currentItem?.audio) return;
    play(currentItem.audio, currentItem.id, false);
    return () => {
      audioRef.current?.pause();
    };
  }, [view, currentItem?.id, currentItem?.audio, play]);

  // When the last section locks, mark once. The guard inside `submit` makes a
  // second render harmless.
  useEffect(() => {
    if (view === 'running' && session?.phase === 'finished') void submit(session);
  }, [view, session, submit]);

  useEffect(() => {
    setConfirmingFinish(false);
  }, [session?.sectionIndex]);

  const start = useCallback(() => {
    const created = createSession(paper, Date.now());
    playedRef.current = new Set();
    audioRef.current?.pause();
    setAttempt(null);
    setError(null);
    setAudioBlocked(false);
    setSession(created);
    setView('running');
  }, [paper]);

  const retake = useCallback(() => {
    clearSession();
    playedRef.current = new Set();
    audioRef.current?.pause();
    setSession(null);
    setAttempt(null);
    setError(null);
    setAudioBlocked(false);
    setView('intro');
  }, []);

  const answer = (id: string, value: string) => {
    setConfirmingFinish(false);
    setSession((previous) => (previous ? answerItem(previous, id, value) : previous));
  };

  const moveItem = (delta: number) => {
    setConfirmingFinish(false);
    setSession((previous) => {
      if (!previous) return previous;
      return withItemIndex(previous, previous.itemIndex + delta);
    });
  };

  const endSection = () => {
    setSession((previous) =>
      previous ? finishSection(previous, Date.now()) : previous,
    );
    setConfirmingFinish(false);
  };

  if (view === 'loading') {
    return (
      <div className="rounded-panel border border-border bg-card p-5">
        <p className="text-sm text-muted-foreground">Checking for a paper in progress…</p>
      </div>
    );
  }

  if (view === 'intro') {
    const total = paper.sections.reduce((sum, section) => sum + section.items.length, 0);
    const seconds = paper.sections.reduce((sum, section) => sum + section.seconds, 0);
    return (
      <div className="rounded-panel border border-border bg-card p-5">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {paper.label}
        </p>
        <h2 className="mt-1 text-lg font-semibold">
          {total} questions · {formatClock(seconds)} · pass at {percent(paper.passShare)}
        </h2>

        <dl className="mt-4 grid gap-2 sm:grid-cols-3">
          {paper.sections.map((section) => (
            <div key={section.kind} className="rounded-chip border border-border px-3 py-2">
              <dt className="text-sm font-medium">{section.label}</dt>
              <dd className="text-xs text-muted-foreground">
                {section.items.length} questions · {formatClock(section.seconds)}
              </dd>
            </div>
          ))}
        </dl>

        <ul className="mt-4 space-y-1 text-xs leading-relaxed text-muted-foreground">
          <li>No feedback until the end; the key is never sent to the browser.</li>
          <li>
            Listening plays once per item. Dictation can be replayed, because spelling is the task.
          </li>
          <li>
            Each section has its own clock, and a finished section locks. Leftover time is
            forfeited, never carried forward.
          </li>
          <li>
            There is no pause. Closing the tab does not stop the clock — it keeps burning, exactly
            as the real paper would. Answers are kept, and the sitting resumes where the clock left
            it, as long as this browser&apos;s storage is enabled.
          </li>
        </ul>

        {error && (
          <p className="mt-4 rounded-chip border border-danger/40 bg-danger/5 px-3 py-2 text-xs leading-relaxed text-danger">
            {error}
          </p>
        )}

        <button type="button" onClick={start} className={`${PRIMARY} mt-4`}>
          Start the paper
        </button>
      </div>
    );
  }

  if (view === 'grading') {
    return (
      <div className="rounded-panel border border-border bg-card p-5">
        <h2 className="text-lg font-semibold">
          {error ? 'The paper is marked only when the server answers' : 'Marking the paper…'}
        </h2>
        {error ? (
          <>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{error}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => session && void submit(session)}
                className={PRIMARY}
              >
                Try marking again
              </button>
              <Link href={`/exam#band-${paper.band}`} className={SECONDARY}>
                Another paper
              </Link>
            </div>
          </>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">
            The answers are being checked against the paper&apos;s key on the server.
          </p>
        )}
      </div>
    );
  }

  if (view === 'result' && attempt) {
    return <ResultView paper={paper} attempt={attempt} onRetake={retake} />;
  }

  if (view === 'running' && session && currentSection && currentItem) {
    const sectionIndex = Math.min(session.sectionIndex, paper.sections.length - 1);
    const section = currentSection;
    const item = currentItem;
    const itemNumber = Math.min(session.itemIndex, section.items.length - 1) + 1;
    const lastSection = sectionIndex >= paper.sections.length - 1;
    const left = session.remaining[sectionIndex] ?? 0;
    const totalLeft = remainingTotal(session);
    const given = session.answers[item.id] ?? '';

    return (
      <div className="space-y-3">
        <div className="rounded-panel border border-border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {paper.label} · {section.label} · question {itemNumber} of{' '}
                {section.items.length}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {formatClock(totalLeft)} left in the paper · no pause
              </p>
            </div>
            <p
              role="timer"
              aria-live="off"
              className={`text-lg font-semibold tabular-nums ${
                left <= 20 ? 'text-danger' : 'text-foreground'
              }`}
            >
              {formatClock(left)}
            </p>
          </div>

          <ol className="flex flex-wrap gap-1.5 border-b border-border px-4 py-2 text-xs">
            {paper.sections.map((entry, index) => {
              const locked = session.locked[index];
              const active = index === sectionIndex;
              return (
                <li
                  key={entry.kind}
                  className={`rounded-chip border px-2 py-0.5 ${
                    active
                      ? 'border-primary bg-primary/10 font-medium text-foreground'
                      : locked
                        ? 'border-border bg-muted text-muted-foreground'
                        : 'border-border text-muted-foreground'
                  }`}
                >
                  {entry.label}
                  <span className="ml-1 text-[10px] uppercase tracking-wide">
                    {locked ? 'locked' : active ? 'now' : 'next'}
                  </span>
                </li>
              );
            })}
          </ol>

          <div className="space-y-4 p-4">
            <p className="text-sm text-muted-foreground">{section.instructions}</p>

            {item.kind === 'choice' ? (
              <>
                {item.audio && (
                  <div className="rounded-chip border border-border bg-background p-3">
                    <p className="text-sm font-medium">Recording</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Plays once when the question opens.
                    </p>
                    {audioBlocked && (
                      <button
                        type="button"
                        onClick={() => play(item.audio!, item.id, true)}
                        className={`${SECONDARY} mt-2`}
                      >
                        Play the recording
                      </button>
                    )}
                  </div>
                )}
                {item.text && (
                  <p lang="zh-CN" className="text-xl leading-loose">
                    {item.text}
                  </p>
                )}
                <p className="text-sm text-muted-foreground">{item.prompt}</p>
                <ol className="space-y-2">
                  {item.options.map((option, index) => {
                    const selected = given === String(index);
                    return (
                      <li key={`${item.id}-${index}`}>
                        <button
                          type="button"
                          onClick={() => answer(item.id, String(index))}
                          aria-pressed={selected}
                          className={`w-full rounded-chip border px-3 py-2 text-left text-sm ${
                            selected
                              ? 'border-primary bg-primary/10 font-medium'
                              : 'border-border hover:bg-secondary'
                          }`}
                        >
                          <span className="mr-2 text-xs text-muted-foreground">{index + 1}</span>
                          <span lang={item.audio ? 'en' : 'zh-CN'}>{option}</span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </>
            ) : (
              <>
                <div className="rounded-chip border border-border bg-background p-3">
                  <p className="text-sm font-medium">Write the line you hear</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {item.characters} characters, punctuation not counted. Replay is allowed.
                  </p>
                  {item.audio && (
                    <button
                      type="button"
                      onClick={() => play(item.audio!, item.id, true)}
                      className={`${SECONDARY} mt-2`}
                    >
                      Play the line
                    </button>
                  )}
                </div>
                <label htmlFor={`written-${item.id}`} className="text-sm font-medium">
                  Your answer
                </label>
                <textarea
                  id={`written-${item.id}`}
                  value={given}
                  onChange={(event) => answer(item.id, event.target.value)}
                  rows={3}
                  lang="zh-CN"
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full resize-none rounded-chip border border-border bg-background px-3 py-2 text-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </>
            )}

            <FeedbackFlag
              surface="exam"
              surfaceDetail={`${paper.label} · ${section.label}`}
              paperId={paper.id}
              exerciseId={item.id}
              prompt={
                item.kind === 'choice'
                  ? `${item.text ? `${item.text}\n` : ''}${item.prompt}`
                  : 'Dictation: write the line you heard in characters.'
              }
              answer={
                item.kind === 'choice'
                  ? given === ''
                    ? ''
                    : (item.options[Number(given)] ?? given)
                  : given
              }
              expected={null}
              label="Flag this question"
            />

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => moveItem(-1)}
                disabled={itemNumber <= 1}
                className={SECONDARY}
              >
                Previous question
              </button>
              <button
                type="button"
                onClick={() => {
                  if (itemNumber >= section.items.length) {
                    if (confirmingFinish) endSection();
                    else setConfirmingFinish(true);
                  } else {
                    moveItem(1);
                  }
                }}
                className={PRIMARY}
              >
                {itemNumber >= section.items.length
                  ? confirmingFinish
                    ? 'End section now — leftover time is lost'
                    : lastSection
                      ? 'Finish paper'
                      : 'Finish section & continue'
                  : 'Next question'}
              </button>
              {itemNumber < section.items.length && (
                <button
                  type="button"
                  onClick={() => {
                    if (confirmingFinish) endSection();
                    else setConfirmingFinish(true);
                  }}
                  className={SECONDARY}
                >
                  {confirmingFinish
                    ? 'End section now — leftover time is lost'
                    : 'Finish this section early'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-panel border border-border bg-card p-5">
      <p className="text-sm text-muted-foreground">Preparing the paper…</p>
    </div>
  );
}

function ResultView({
  paper,
  attempt,
  onRetake,
}: {
  paper: ClientPaper;
  attempt: ExamAttempt;
  onRetake: () => void;
}) {
  const byId = useMemo(() => {
    const map = new Map<string, ClientPaperItem>();
    for (const section of paper.sections) {
      for (const item of section.items) map.set(item.id, item);
    }
    return map;
  }, [paper]);

  const weakest = attempt.sections
    .filter((section) => section.total > 0)
    .slice()
    .sort((a, b) => a.share - b.share)[0];

  return (
    <div className="space-y-5">
      <div
        className={`rounded-panel border p-5 ${
          attempt.score.passed
            ? 'border-success/50 bg-success/5'
            : 'border-danger/50 bg-danger/5'
        }`}
      >
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {attempt.label}
        </p>
        <p className="mt-1 text-3xl font-semibold tabular-nums">
          {attempt.score.points} / {attempt.score.maxPoints}
        </p>
        <p className="mt-1 text-sm">
          {attempt.score.passed ? 'Above the pass mark' : 'Below the pass mark'} —{' '}
          {percent(attempt.score.share)} against {percent(attempt.score.passShare)}.
        </p>
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
          One sitting is one sample, not a verdict. The sections below say what to practise; the
          readiness panel says how much this sample can be trusted.
        </p>
      </div>

      <div className="rounded-panel border border-border bg-card p-5">
        <h3 className="text-sm font-semibold">By section</h3>
        <ul className="mt-3 space-y-3">
          {attempt.sections.map((section) => (
            <li key={section.kind}>
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                <span className="font-medium">{section.label}</span>
                <span className="tabular-nums text-muted-foreground">
                  {section.correct} / {section.total} · {Math.round(section.secondsUsed / 60)} min
                  used
                </span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className={`h-full ${
                    section.share >= attempt.score.passShare ? 'bg-success' : 'bg-danger'
                  }`}
                  style={{ width: `${Math.round(section.share * 100)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      </div>

      {weakest && weakest.share < 1 && (
        <div className="rounded-panel border border-border bg-card p-5">
          <h3 className="text-sm font-semibold">What to work on</h3>
          <p className="mt-1 text-sm">
            Weakest section: <span className="font-medium">{weakest.label}</span> at{' '}
            {percent(weakest.share)}.
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {SECTION_REMEDY[weakest.kind].why}
          </p>
          <Link href={SECTION_REMEDY[weakest.kind].drill} className={`${PRIMARY} mt-3`}>
            {SECTION_REMEDY[weakest.kind].label}
          </Link>
        </div>
      )}

      {weakest && weakest.share >= 1 && (
        <div className="rounded-panel border border-border bg-card p-5">
          <h3 className="text-sm font-semibold">What to work on</h3>
          <p className="mt-1 text-sm">
            Nothing to single out: every section was fully correct on this paper.{' '}
            {paper.band < 6
              ? 'Try a paper at the next band when you want a harder sample.'
              : 'This is the top band of the mock papers.'}
          </p>
        </div>
      )}

      <div className="rounded-panel border border-border bg-card p-5">
        <h3 className="text-sm font-semibold">Question review</h3>
        <ul className="mt-2 divide-y divide-border">
          {attempt.items.map((item) => {
            const source = byId.get(item.id);
            const prompt =
              source?.kind === 'choice'
                ? source.prompt
                : 'Write the line you heard in characters.';
            return (
              <li key={item.id} className="py-3 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-xs uppercase tracking-wide text-muted-foreground">
                    {itemLabel(item)}
                  </p>
                  <span
                    className={`text-xs font-medium ${
                      item.correct ? 'text-success' : 'text-danger'
                    }`}
                  >
                    {item.correct ? 'correct' : 'wrong'}
                  </span>
                </div>
                <p className="mt-1 text-muted-foreground">{prompt}</p>
                {item.sourceText && (
                  <p lang="zh-CN" className="mt-1 text-lg leading-relaxed">
                    {item.sourceText}
                  </p>
                )}
                {item.kind === 'choice' && item.options && (
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    Answer: <span lang={source?.kind === 'choice' && source.audio ? 'en' : 'zh-CN'}>
                      {item.expected}
                    </span>
                    {item.given !== null && !item.correct
                      ? ` · you chose “${chosenOption(item.given, item.options)}”`
                      : ''}
                  </p>
                )}
                {item.kind === 'dictation' && (
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    Expected “{item.expected}”
                    {item.pinyin ? ` · ${item.pinyin}` : ''}
                    {item.en ? ` · ${item.en}` : ''}
                    {item.given !== null ? ` · you wrote “${item.given}”` : ' · left blank'}
                  </p>
                )}
                <FeedbackFlag
                  className="mt-1"
                  surface="exam"
                  surfaceDetail={`${item.section} · result`}
                  paperId={paper.id}
                  exerciseId={item.id}
                  prompt={`${prompt}${item.sourceText ? `\n${item.sourceText}` : ''}`}
                  answer={item.given ?? ''}
                  expected={item.expected ?? null}
                  label="Flag this question"
                />
              </li>
            );
          })}
        </ul>
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onRetake} className={PRIMARY}>
          Retake this paper
        </button>
        <Link href={`/exam#band-${paper.band}`} className={SECONDARY}>
          Another paper at HSK {paper.band}
        </Link>
        <Link href="/exam" className={SECONDARY}>
          All papers
        </Link>
      </div>
    </div>
  );
}
