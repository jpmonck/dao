'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';

import {
  ATTEMPTS_CHANGED_EVENT,
  attemptsForBand,
  bandTrend,
  readAttempts,
  type ExamAttempt,
} from '@/lib/exam/attempts';
import { estimateReadiness, type CalibrationReport } from '@/lib/exam/readiness';

function percent(share: number): string {
  return `${Math.round(share * 100)}%`;
}

/** A choice answer is stored as an index; show the option the learner picked. */
function chosenText(item: { given: string | null; options?: string[] }): string {
  if (item.given === null) return '';
  const index = Number(item.given);
  return Number.isInteger(index) && item.options?.[index] !== undefined
    ? item.options[index]!
    : item.given;
}

function minutes(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)} sec`;
  return `${Math.round(seconds / 60)} min`;
}

const SECTION_NAME: Record<ExamAttempt["items"][number]["section"], string> = {
  listening: "Listening",
  reading: "Reading",
  writing: "Writing",
};

/** Turn a stored item id such as "hsk1-mock-a.l.03" into "Listening · question 3". */
function itemLabel(item: ExamAttempt["items"][number]): string {
  const number = Number(item.id.split(".").pop());
  const position = Number.isFinite(number) && number > 0 ? String(number) : "";
  return `${SECTION_NAME[item.section]} · question ${position}`.trim();
}

function useAttempts(): ExamAttempt[] | null {
  const [attempts, setAttempts] = useState<ExamAttempt[] | null>(null);

  useEffect(() => {
    const load = () => setAttempts(readAttempts());
    load();
    window.addEventListener(ATTEMPTS_CHANGED_EVENT, load);
    window.addEventListener('storage', load);
    return () => {
      window.removeEventListener(ATTEMPTS_CHANGED_EVENT, load);
      window.removeEventListener('storage', load);
    };
  }, []);

  return attempts;
}

function ReliabilityTable({ calibration }: { calibration: CalibrationReport }) {
  return (
    <div className="mt-3 overflow-hidden rounded-chip border border-border">
      <div className="grid grid-cols-[1fr_auto_auto_auto] gap-2 bg-secondary/60 px-3 py-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        <span>Predicted</span>
        <span className="text-right">n</span>
        <span className="text-right">Said</span>
        <span className="text-right">Happened</span>
      </div>
      {calibration.bins.map((bin) => (
        <div
          key={`${bin.lower}-${bin.upper}`}
          className="grid grid-cols-[1fr_auto_auto_auto] gap-2 border-t border-border px-3 py-1.5 text-xs tabular-nums"
        >
          <span>
            {bin.lower.toFixed(1)}–{bin.upper.toFixed(1)}
          </span>
          <span className="text-right text-muted-foreground">{bin.count}</span>
          <span className="text-right">{bin.predicted.toFixed(2)}</span>
          <span className="text-right">{bin.observed.toFixed(2)}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * Readiness, with its error stated rather than implied.
 *
 * There is no badge and no guarantee: the number is a posterior probability
 * with a name for how much it has been checked. Below 100 attempts it says so,
 * because the plan's exit gate is calibration on 100 mocks and pretending
 * otherwise would be the one thing this panel must not do.
 */
export function ReadinessPanel({ band }: { band: number }) {
  const attempts = useAttempts();
  const estimate = useMemo(
    () => estimateReadiness(attempts ?? [], band),
    [attempts, band],
  );

  if (attempts === null) {
    return (
      <div className="rounded-panel border border-border bg-card p-5">
        <h3 className="text-sm font-semibold">Readiness</h3>
        <p className="mt-2 text-sm text-muted-foreground">Reading this browser&apos;s attempts…</p>
      </div>
    );
  }

  return (
    <div className="rounded-panel border border-border bg-card p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">Readiness at HSK {band}</h3>
        <span className="rounded-chip border border-border bg-secondary px-2 py-0.5 text-[11px] text-muted-foreground">
          {estimate.calibrationLabel}
        </span>
      </div>

      <p className="mt-2 text-3xl font-semibold tabular-nums">
        {percent(estimate.probability)}
        <span className="ml-2 text-sm font-normal text-muted-foreground">
          chance of passing a fresh paper at this band
        </span>
      </p>

      <p className="mt-2 text-sm leading-relaxed text-foreground">{estimate.headline}</p>
      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{estimate.errorSentence}</p>

      {estimate.calibration.available &&
      estimate.calibration.brier !== null &&
      estimate.calibration.meanAbsoluteError !== null ? (
        <div className="mt-3 grid gap-2 text-xs text-muted-foreground sm:grid-cols-3">
          <p>
            Prediction error{' '}
            <span className="font-medium tabular-nums text-foreground">
              {estimate.calibration.brier.toFixed(3)}
            </span>
          </p>
          <p>
            Typical miss{' '}
            <span className="font-medium tabular-nums text-foreground">
              {estimate.calibration.meanAbsoluteError.toFixed(3)}
            </span>
          </p>
          <p>
            Mocks counted{' '}
            <span className="font-medium tabular-nums text-foreground">
              {estimate.calibration.considered}
            </span>
          </p>
        </div>
      ) : (
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
          There is no track record yet: {estimate.attempts} of{' '}
          {estimate.calibration.target} attempts.{' '}
          {estimate.attempts === 0
            ? 'The estimate above is a starting guess, not a measurement.'
            : `The estimate above is that starting guess adjusted by ${estimate.attempts} result${
                estimate.attempts === 1 ? '' : 's'
              }, not a measured track record.`}
        </p>
      )}

      {estimate.calibration.available && <ReliabilityTable calibration={estimate.calibration} />}

      <details className="mt-3 text-xs leading-relaxed text-muted-foreground">
        <summary className="cursor-pointer select-none py-1 font-medium text-foreground">
          How this number is made
        </summary>
        <div className="mt-2 space-y-2">
          <p>
            Each completed paper at this level is one pass or one fail. The estimate starts at a
            neutral 50% — the same weight as three imagined passes and three imagined fails — and
            moves with each real result: (3 + passes) / (6 + papers). That is the percentage shown.
          </p>
          <p>
            Only papers at this level count. A pass at another level is left out on purpose: the
            papers test different words, so mixing them would overstate what the results show.
          </p>
          <p>
            Predictions are checked in the order you sat the papers. The first paper is judged
            against the 50% starting point alone, and each later paper only against the papers
            before it. Nothing is scored with hindsight.
          </p>
          <p>
            The prediction error measures how wrong those percentages were, squared, from 0 (perfect)
            to 1 (as wrong as possible): always guessing 50% scores 0.25. The typical miss is the plain
            gap between the percentage shown and what happened. The table groups past predictions
            and compares the average prediction with the share that actually passed.
          </p>
        </div>
      </details>

      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
        This is a practice estimate, not an HSK result. It cannot promise an official outcome.
      </p>
    </div>
  );
}

function AttemptRow({ attempt }: { attempt: ExamAttempt }) {
  const [open, setOpen] = useState(false);
  const when = new Date(attempt.finishedAt).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  const seconds = attempt.sections.reduce((total, section) => total + section.secondsUsed, 0);
  const mistakes = attempt.items.filter((item) => !item.correct);

  return (
    <li className="border-t border-border first:border-t-0">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full flex-wrap items-baseline justify-between gap-2 px-1 py-2 text-left text-sm hover:bg-secondary/40"
      >
        <span className="font-medium tabular-nums">
          {percent(attempt.score.share)}
          <span
            className={`ml-2 text-xs font-normal ${
              attempt.score.passed ? 'text-success' : 'text-danger'
            }`}
          >
            {attempt.score.passed ? 'pass' : 'fail'}
          </span>
        </span>
        <span className="text-xs text-muted-foreground">
          {when} · {attempt.label} · {minutes(seconds)}
        </span>
        <span className="text-xs text-muted-foreground">
          {open ? 'Hide mistakes' : `${mistakes.length} to review`}
        </span>
      </button>
      {open && (
        <div className="px-1 pb-3">
          {mistakes.length === 0 ? (
            <p className="text-xs text-muted-foreground">Nothing wrong on this paper.</p>
          ) : (
            <ul className="space-y-2">
              {mistakes.map((item) => (
                <li key={item.id} className="rounded-chip border border-border bg-background px-3 py-2">
                  <p className="text-xs text-muted-foreground">{itemLabel(item)}</p>
                  {item.sourceText && (
                    <p lang="zh-CN" className="text-base leading-relaxed">
                      {item.sourceText}
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    You answered{' '}
                    {item.given
                      ? `“${chosenText(item)}”`
                      : 'nothing'}
                    . Expected {item.expected ?? '—'}
                    {item.pinyin ? ` · ${item.pinyin}` : ''}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </li>
  );
}

export function HistoryPanel({ band }: { band: number }) {
  const attempts = useAttempts();
  const rows = useMemo(
    () => (attempts ? attemptsForBand(attempts, band) : []),
    [attempts, band],
  );
  const trend = useMemo(() => (attempts ? bandTrend(attempts, band) : []), [attempts, band]);

  if (attempts === null) {
    return (
      <div className="rounded-panel border border-border bg-card p-5">
        <h3 className="text-sm font-semibold">Your history at HSK {band}</h3>
        <p className="mt-2 text-sm text-muted-foreground">Reading this browser&apos;s attempts…</p>
      </div>
    );
  }

  return (
    <div className="rounded-panel border border-border bg-card p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">Your history at HSK {band}</h3>
        <span className="text-xs text-muted-foreground">
          {rows.length} completed {rows.length === 1 ? 'paper' : 'papers'}
        </span>
      </div>

      {rows.length === 0 ? (
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          No completed paper at this band yet. Pick one above; the result is kept in this browser
          when storage is enabled, and nothing is sent to an account.
        </p>
      ) : (
        <>
          <div className="mt-4">
            <p className="text-xs text-muted-foreground">Last {trend.length}, oldest first</p>
            <div className="mt-2 flex items-end gap-1.5" aria-hidden="true">
              {trend.map((entry) => (
                <div key={entry.attemptId} className="flex flex-1 flex-col items-center gap-1">
                  <div className="flex h-16 w-full items-end rounded-sm bg-muted">
                    <div
                      className={`w-full rounded-sm ${
                        entry.passed ? 'bg-success' : 'bg-danger'
                      }`}
                      style={{ height: `${Math.max(4, Math.round(entry.share * 100))}%` }}
                    />
                  </div>
                  <span className="text-[10px] tabular-nums text-muted-foreground">
                    {percent(entry.share)}
                  </span>
                </div>
              ))}
            </div>
            <p className="sr-only">
              {trend
                .map(
                  (entry) =>
                    `${new Date(entry.finishedAt).toLocaleDateString("en-US")}: ${percent(entry.share)}, ${
                      entry.passed ? 'pass' : 'fail'
                    }`,
                )
                .join('. ')}
            </p>
          </div>

          <ul className="mt-3">
            {[...rows].reverse().map((attempt) => (
              <AttemptRow key={attempt.id} attempt={attempt} />
            ))}
          </ul>
        </>
      )}

      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
        Saved in this browser only. Signing in is for carrying your attempts between devices, never
        for unlocking a paper.
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        <Link href="/exam" className="underline underline-offset-4 hover:text-foreground">
          All bands
        </Link>
      </p>
    </div>
  );
}
