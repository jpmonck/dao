'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';

import { recordPracticeAttempt } from '@/lib/drills/local-log';
import { scorePaper, SECTION_REMEDY, type PaperScore } from '@/lib/exam/score';
import type { Paper, PaperItem, SectionKind } from '@/lib/exam/paper';
import { gradeDictation } from '@/lib/drills/dictation-grade';

/**
 * The paper runner.
 *
 * Deliberately unfriendly in three ways, because a practice paper that is
 * friendly is measuring the wrong thing:
 *
 * 1. no feedback until the end — seeing "correct" after each item turns the exam
 *    into a drill with a timer;
 * 2. listening plays once — the replay button is what the listening drill is
 *    for, and replaying is a different skill;
 * 3. the clock runs per section and moves on — running out of time is a result.
 */

type Phase = 'intro' | 'running' | 'reviewing' | 'done';

const PRIMARY =
  'inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50';
const SECONDARY =
  'inline-flex items-center justify-center rounded-md border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-secondary';

function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

export function PaperRunner({ paper }: { paper: Paper }) {
  const [phase, setPhase] = useState<Phase>('intro');
  const [sectionIndex, setSectionIndex] = useState(0);
  const [itemIndex, setItemIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [results, setResults] = useState<Map<string, boolean>>(new Map());
  const [remaining, setRemaining] = useState(0);
  const [voiceState, setVoiceState] = useState<'pending' | 'ready' | 'missing'>('pending');
  const voiceRef = useRef<SpeechSynthesisVoice | null>(null);

  const section = paper.sections[sectionIndex] ?? null;
  const item = section?.items[itemIndex] ?? null;

  const speak = useCallback((text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (typeof SpeechSynthesisUtterance === 'undefined') return;
    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'zh-CN';
    utterance.rate = 0.92;
    if (voiceRef.current) utterance.voice = voiceRef.current;
    synth.speak(utterance);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setVoiceState('missing');
      return;
    }
    const synth = window.speechSynthesis;
    const pick = () => {
      const mandarin = synth.getVoices().filter((voice) => voice.lang.toLowerCase().startsWith('zh'));
      voiceRef.current = mandarin[0] ?? null;
      setVoiceState(mandarin.length > 0 ? 'ready' : synth.getVoices().length > 0 ? 'missing' : 'pending');
    };
    pick();
    synth.addEventListener?.('voiceschanged', pick);
    return () => {
      synth.removeEventListener?.('voiceschanged', pick);
      synth.cancel();
    };
  }, []);

  const begin = useCallback(() => {
    setPhase('running');
    setSectionIndex(0);
    setItemIndex(0);
    setAnswers({});
    setResults(new Map());
    setRemaining(paper.sections[0]?.seconds ?? 0);
  }, [paper.sections]);

  // The section clock. It moves the paper on at zero rather than letting it
  // stall: unanswered items are simply wrong, which is what happens in a real
  // sitting.
  useEffect(() => {
    if (phase !== 'running') return;
    const timer = window.setInterval(() => {
      setRemaining((value) => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase, sectionIndex]);

  const nextSection = useCallback(() => {
    const next = sectionIndex + 1;
    if (next >= paper.sections.length) {
      setPhase('reviewing');
      return;
    }
    setSectionIndex(next);
    setItemIndex(0);
    setRemaining(paper.sections[next]?.seconds ?? 0);
  }, [sectionIndex, paper.sections]);

  useEffect(() => {
    if (phase === 'running' && remaining === 0 && section) nextSection();
  }, [phase, remaining, section, nextSection]);

  // Play a listening item once, when it appears.
  const audio = item?.kind === 'choice' ? item.audio : undefined;
  useEffect(() => {
    if (phase !== 'running' || !audio) return;
    speak(audio);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audio, itemIndex, sectionIndex, phase]);

  const commitResults = useCallback(() => {
    const next = new Map<string, boolean>();
    for (const paperSection of paper.sections) {
      for (const paperItem of paperSection.items) {
        const answer = answers[paperItem.id];
        if (paperItem.kind === 'choice') {
          next.set(paperItem.id, Number(answer) === paperItem.answerIndex);
        } else {
          const graded = gradeDictation(paperItem, answer ?? '');
          next.set(paperItem.id, graded.score >= 0.8);
        }
      }
    }
    setResults(next);
    setPhase('done');
    const score = scorePaper(paper, next);
    recordPracticeAttempt({
      at: new Date().toISOString(),
      kind: 'listening',
      band: paper.band,
      correct: score.passed,
      point: 'mock-paper',
    });
  }, [paper, answers]);

  const score = useMemo(() => scorePaper(paper, results), [paper, results]);

  if (phase === 'intro') {
    return (
      <div className="rounded-xl border border-border bg-card p-5">
        <h2 className="text-lg font-semibold">{paper.label} practice paper</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {paper.sections.reduce((total, entry) => total + entry.items.length, 0)} items across{' '}
          {paper.sections.length} sections. Pass mark {Math.round(paper.passShare * 100)}%.
        </p>
        <dl className="mt-4 grid gap-2 sm:grid-cols-3">
          {paper.sections.map((entry) => (
            <div key={entry.kind} className="rounded-md border border-border px-3 py-2">
              <dt className="text-sm font-medium">{entry.label}</dt>
              <dd className="text-xs text-muted-foreground">
                {entry.items.length} items · {formatClock(entry.seconds)}
              </dd>
            </div>
          ))}
        </dl>
        {voiceState === 'missing' && (
          <p className="mt-4 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            No Mandarin voice is installed, so the listening section will be silent. Add a Chinese
            voice in your system settings before starting, or the paper cannot measure listening.
          </p>
        )}
        <ul className="mt-4 space-y-1 text-xs leading-relaxed text-muted-foreground">
          <li>No feedback until the end. Correct-answer highlighting turns a paper into a drill.</li>
          <li>Listening plays once per item. Replay is a different skill.</li>
          <li>Each section has a clock. Running out of time ends the section.</li>
        </ul>
        <button type="button" onClick={begin} className={`${PRIMARY} mt-4`}>
          Start the paper
        </button>
      </div>
    );
  }

  if (phase === 'running' && section && item) {
    const answer = answers[item.id];
    return (
      <div className="rounded-xl border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {section.label} · item {itemIndex + 1} of {section.items.length}
          </p>
          <p
            className={`text-sm tabular-nums ${
              remaining <= 20 ? 'font-semibold text-rose-600 dark:text-rose-400' : 'text-muted-foreground'
            }`}
            aria-live="off"
          >
            {formatClock(remaining)} left
          </p>
        </div>

        <div className="space-y-4 p-4">
          <p className="text-sm text-muted-foreground">{section.instructions}</p>

          {item.kind === 'choice' ? (
            <>
              {item.audio && (
                <div className="rounded-lg border border-border bg-background p-4">
                  <p className="text-sm font-medium">Audio</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Played once. {voiceState === 'missing' ? 'No voice installed.' : ''}
                  </p>
                </div>
              )}
              {item.text && (
                <p lang="zh-CN" className="text-xl leading-loose">
                  {item.text}
                </p>
              )}
              <p className="text-sm text-muted-foreground">{item.prompt}</p>
              <ol className="space-y-2">
                {item.options.map((option, index) => (
                  <li key={`${item.id}-${index}`}>
                    <button
                      type="button"
                      onClick={() => setAnswers((previous) => ({ ...previous, [item.id]: String(index) }))}
                      aria-pressed={answer === String(index)}
                      className={`w-full rounded-md border px-3 py-2 text-left text-sm ${
                        answer === String(index)
                          ? 'border-primary bg-primary/10 font-medium'
                          : 'border-border hover:bg-secondary'
                      }`}
                    >
                      <span className="mr-2 text-xs text-muted-foreground">{index + 1}</span>
                      <span lang={item.audio ? 'en' : 'zh-CN'}>{option}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <>
              <div className="rounded-lg border border-border bg-background p-4">
                <button type="button" onClick={() => speak(item.hanzi)} className={SECONDARY}>
                  Play the line
                </button>
                <p className="mt-2 text-xs text-muted-foreground">Write it in characters.</p>
              </div>
              <label htmlFor={`written-${item.id}`} className="text-sm font-medium">
                Your answer
              </label>
              <textarea
                id={`written-${item.id}`}
                value={answer ?? ''}
                onChange={(event) =>
                  setAnswers((previous) => ({ ...previous, [item.id]: event.target.value }))
                }
                rows={2}
                lang="zh-CN"
                autoComplete="off"
                spellCheck={false}
                className="w-full resize-none rounded-md border border-border bg-background px-3 py-2 text-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setAnswers((previous) => ({ ...previous, [item.id]: previous[item.id] ?? '' }));
                if (itemIndex + 1 >= section.items.length) nextSection();
                else setItemIndex(itemIndex + 1);
              }}
              className={PRIMARY}
            >
              {itemIndex + 1 >= section.items.length ? 'Next section' : 'Next item'}
            </button>
            <button
              type="button"
              onClick={() => {
                if (itemIndex + 1 >= section.items.length) nextSection();
                else setItemIndex(itemIndex + 1);
              }}
              className={SECONDARY}
            >
              Skip
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (phase === 'reviewing') {
    return (
      <div className="rounded-xl border border-border bg-card p-5">
        <h2 className="text-lg font-semibold">Paper finished</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Nothing is scored until you ask, so a guess made in the last second costs what it should.
        </p>
        <button type="button" onClick={commitResults} className={`${PRIMARY} mt-4`}>
          Mark the paper
        </button>
      </div>
    );
  }

  return <Report paper={paper} score={score} />;
}

function Report({ paper, score }: { paper: Paper; score: PaperScore }) {
  return (
    <div className="space-y-5">
      <div
        className={`rounded-xl border p-5 ${
          score.passed
            ? 'border-emerald-500/50 bg-emerald-500/5'
            : 'border-rose-500/50 bg-rose-500/5'
        }`}
      >
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {paper.label} practice paper
        </p>
        <p className="mt-1 text-3xl font-semibold tabular-nums">
          {score.points} / {score.maxPoints}
        </p>
        <p className="mt-1 text-sm">
          {score.passed ? 'Above the pass mark' : 'Below the pass mark'} — {Math.round(score.share * 100)}%
          against {Math.round(score.passShare * 100)}%.
        </p>
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
          One sitting is noise, not a verdict. Use the sections below to decide what to practise,
          then come back in a fortnight.
        </p>
      </div>

      <div className="rounded-xl border border-border bg-card p-5">
        <h3 className="text-sm font-semibold">By section</h3>
        <ul className="mt-3 space-y-3">
          {score.sections.map((section) => (
            <li key={section.kind}>
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="font-medium">{section.label}</span>
                <span className="tabular-nums text-muted-foreground">
                  {section.correct} / {section.total}
                </span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className={`h-full ${
                    section.share >= score.passShare ? 'bg-emerald-500' : 'bg-rose-500'
                  }`}
                  style={{ width: `${Math.round(section.share * 100)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      </div>

      {score.weakest && (
        <div className="rounded-xl border border-border bg-card p-5">
          <h3 className="text-sm font-semibold">What to work on</h3>
          <p className="mt-1 text-sm">
            Weakest section: <span className="font-medium">{score.weakest.label}</span> at{' '}
            {Math.round(score.weakest.share * 100)}%.
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {SECTION_REMEDY[score.weakest.kind].why}
          </p>
          <Link
            href={SECTION_REMEDY[score.weakest.kind].drill}
            className={`${PRIMARY} mt-3`}
          >
            {SECTION_REMEDY[score.weakest.kind].label}
          </Link>
        </div>
      )}

      <div className="rounded-xl border border-border bg-card p-5">
        <h3 className="text-sm font-semibold">Item review</h3>
        <ul className="mt-2 divide-y divide-border">
          {paper.sections.flatMap((section) =>
            section.items.map((item) => (
              <li key={item.id} className="py-2 text-sm">
                <ItemReview item={item} />
              </li>
            )),
          )}
        </ul>
      </div>

      <div className="rounded-xl border border-border bg-card p-5">
        <h3 className="text-sm font-semibold">What this paper is not</h3>
        <ul className="mt-2 space-y-1 text-xs leading-relaxed text-muted-foreground">
          {paper.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      </div>

      <div className="flex flex-wrap gap-2">
        <Link href="/exam" className={SECONDARY}>
          Another paper
        </Link>
        <Link href="/drills" className={SECONDARY}>
          Drills
        </Link>
      </div>
    </div>
  );
}

function ItemReview({ item }: { item: PaperItem }) {
  if (item.kind === 'dictation') {
    return (
      <div>
        <p lang="zh-CN" className="text-base">
          {item.hanzi}
        </p>
        <p className="text-xs text-muted-foreground">
          {item.pinyin} · {item.en}
        </p>
      </div>
    );
  }
  return (
    <div>
      <p lang="zh-CN" className="text-base">
        {item.text ?? item.audio}
      </p>
      <p className="text-xs text-muted-foreground">
        {item.options[item.answerIndex]}
        {item.pinyin ? ` · ${item.pinyin}` : ''}
      </p>
    </div>
  );
}
