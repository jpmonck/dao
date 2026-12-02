'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';

import {
  COVERAGE_COPY,
  READING_BANDS,
  bandLabel,
  type ReadingEntry,
} from '@/lib/reading/shared';
import { FeedbackFlag } from '@/components/feedback/FeedbackFlag';
import { classifyCoverage, USABLE_COVERAGE } from '@/lib/reading/coverage';
import { isChineseText } from '@/lib/content/pinyin';

/**
 * The reading queue.
 *
 * Band is a control, not a guess: the coverage below is measured against the
 * HSK vocabulary list for the selected band, and the page says so. Switching
 * band re-ranks instantly because the server shipped every text measured at
 * every band.
 */

const FIT_STYLES = {
  extensive: 'border-success/40 bg-success/10 text-success',
  usable: 'border-brand/40 bg-brand/10 text-brand',
  study: 'border-border bg-muted text-muted-foreground',
} as const;

function percent(ratio: number): string {
  return `${(ratio * 100).toFixed(ratio >= 0.999 ? 0 : 1)}%`;
}

export function ReadingQueue({ entries }: { entries: ReadingEntry[] }) {
  const [band, setBand] = useState(1);
  const [showStudy, setShowStudy] = useState(false);

  const index = READING_BANDS.indexOf(band as (typeof READING_BANDS)[number]);

  const { queue, study } = useMemo(() => {
    const withRatio = entries.map((entry) => ({ entry, ratio: entry.ratios[index] ?? 0 }));
    const readable = withRatio.filter((row) => row.ratio >= USABLE_COVERAGE);
    const below = withRatio.filter((row) => row.ratio < USABLE_COVERAGE);
    return {
      queue: readable.sort(
        (a, b) =>
          b.ratio - a.ratio || b.entry.band - a.entry.band || a.entry.id.localeCompare(b.entry.id),
      ),
      study: below.sort((a, b) => b.ratio - a.ratio || a.entry.band - b.entry.band),
    };
  }, [entries, index]);

  return (
    <section aria-labelledby="queue-heading" className="mt-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="queue-heading" className="text-lg font-semibold">
            Read something at your level
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            {entries.length} pieces written for this course, dialogues and graded reading. Each one
            is measured against the vocabulary of the band you choose: the share of running words
            you would already know. Nothing here is rated by feel.
          </p>
        </div>
        <div role="group" aria-label="Your vocabulary band" className="flex flex-wrap gap-1">
          {READING_BANDS.map((option) => (
            <button
              key={option}
              onClick={() => setBand(option)}
              aria-pressed={band === option}
              className={`rounded-chip border px-2.5 py-1 text-xs font-medium tabular-nums transition-colors ${
                band === option
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card hover:bg-muted'
              }`}
            >
              {bandLabel(option)}
            </button>
          ))}
        </div>
      </div>

      <p className="mt-3 rounded-chip border border-border bg-muted/40 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
        <span className="font-medium text-foreground">Baseline:</span> knowing every word in{" "}
        {bandLabel(band)} and below. This is the syllabus list, not a claim about what you personally
        have learned. {queue.length} of {entries.length} pieces clear 95% at this level.
      </p>
      <FeedbackFlag
        className="mt-2"
        surface="reading"
        surfaceDetail={`${bandLabel(band)} · queue`}
        prompt={`Reading queue at ${bandLabel(band)}; ${queue.length} of ${entries.length} pieces clear 95%.`}
        answer=""
        expected={null}
        label="Flag the queue"
      />

      {queue.length === 0 ? (
        <p className="mt-4 rounded-chip border border-border bg-card p-4 text-sm text-muted-foreground">
          Nothing in the library is readable at this band yet. That is honest, not broken: the
          dialogues were written to each unit&apos;s vocabulary, so the earliest ones come first.
          Choose a higher band to see what is coming.
        </p>
      ) : (
        <ul className="mt-4 grid gap-3 md:grid-cols-2">
          {queue.map(({ entry, ratio }, index) => {
            const fit = classifyCoverage(ratio);
            return (
              <li key={entry.id}>
                <Link
                  href={`/read/${entry.id}?band=${band}`}
                  className="block h-full rounded-chip border border-border bg-card p-4 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 lang={isChineseText(entry.title) ? "zh-CN" : undefined} className="font-medium leading-tight">
                        {index === 0 && (
                          <span className="mr-2 rounded-chip border border-brand/40 bg-brand/10 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-brand">
                            Next up
                          </span>
                        )}
                        {entry.title}
                      </h3>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {bandLabel(entry.band)} · {entry.length} characters
                        {entry.genre ? ` · ${entry.genre}` : ''}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-chip border px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide ${FIT_STYLES[fit]}`}
                    >
                      {COVERAGE_COPY[fit].label}
                    </span>
                  </div>
                  <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
                    {entry.setting}
                  </p>
                  <p className="mt-2 text-xs tabular-nums text-muted-foreground">
                    {percent(ratio)} of words known
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {study.length > 0 && (
        <div className="mt-6">
          <button
            onClick={() => setShowStudy((shown) => !shown)}
            aria-expanded={showStudy}
            className="rounded-chip border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted"
          >
            {showStudy ? 'Hide' : 'Show'} {study.length} below 95% (study, not reading)
          </button>
          {showStudy && (
            <ul className="mt-3 divide-y divide-border rounded-chip border border-border bg-card">
              {study.map(({ entry, ratio }) => (
                <li key={entry.id} className="flex items-center justify-between gap-3 px-4 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm">{entry.title}</p>
                    <p className="text-xs text-muted-foreground">{bandLabel(entry.band)}</p>
                  </div>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                    {percent(ratio)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
