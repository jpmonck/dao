import type { Metadata } from 'next';
import Link from 'next/link';

import { ExamHomePanels } from '@/components/exam/ExamHomePanels';
import { MOCK_BANDS, PAPER_VARIANTS } from '@/lib/exam/types';
import { paperSummaries } from '@/lib/exam/paper';
import { displaySerif } from '@/lib/fonts/display';

export const metadata: Metadata = {
  title: 'Mock papers',
  description:
    'Three fixed, timed mock papers per band, marked on the server against the real 60% pass mark. Free, anonymous, and stored in this browser.',
};

function minutes(seconds: number): string {
  return `${Math.round(seconds / 60)} min`;
}

function sectionsLine(summary: ReturnType<typeof paperSummaries>[number]): string {
  return summary.sections
    .map((section) => {
      const unit =
        section.kind === 'writing'
          ? section.items === 1
            ? 'task'
            : 'tasks'
          : section.items === 1
            ? 'question'
            : 'questions';
      return `${section.kind} ${section.items} ${unit}`;
    })
    .join(' · ');
}

export default function ExamPage() {
  const summaries = paperSummaries();

  return (
    <div className={`min-h-surface bg-background ${displaySerif.variable}`}>
      <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            <li>
              <Link href="/plan" className="underline-offset-4 hover:underline">
                Plan
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="font-medium text-foreground">
              Mock papers
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-2xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Fixed · timed · marked on the server
          </p>
          <h1 className="font-display text-display">Mock papers</h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            Eighteen papers: three at each band from HSK 1 to HSK 6. Every paper is fixed, so the
            same paper is the same set of questions on every request, on every device, and after
            every deploy. The three papers at a band are different questions, not three labels on
            one paper.
          </p>
          <p className="text-sm leading-relaxed text-muted-foreground">
            The shape and proportions are the exam&apos;s. The length is scaled down to fit one
            sitting, and the picture tasks are absent. It is not an official paper and it is not
            licensed; it is assembled from material this course teaches.
          </p>
        </header>

        <section aria-labelledby="papers-heading" className="mt-8">
          <h2 id="papers-heading" className="sr-only">
            Choose a paper
          </h2>

          <div className="space-y-8">
            {MOCK_BANDS.map((band) => {
              const papers = summaries.filter((entry) => entry.band === band);
              const first = papers[0];
              if (!first) return null;
              return (
                <section key={band} aria-labelledby={`band-${band}`}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 id={`band-${band}`} className="text-base font-semibold">
                      HSK {band}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Scaled from the real paper: listening {first.scaling.listening.ours} of{' '}
                      {first.scaling.listening.real} questions, reading{' '}
                      {first.scaling.reading.ours} of {first.scaling.reading.real} questions
                      {first.scaling.writing.real > 0
                        ? `, writing ${first.scaling.writing.ours} of ${first.scaling.writing.real} tasks`
                        : ', no writing section at this band'}
                      .
                    </p>
                  </div>

                  <ul className="mt-3 grid gap-3 sm:grid-cols-3">
                    {PAPER_VARIANTS.map((variant) => {
                      const paper = papers.find((entry) => entry.variant === variant);
                      if (!paper) return null;
                      return (
                        <li key={paper.id}>
                          <article className="flex h-full flex-col rounded-panel border border-border bg-card p-4">
                            <h4 className="text-sm font-semibold">Mock {variant.toUpperCase()}</h4>
                            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                              {paper.items} questions · {minutes(paper.seconds)}
                            </p>
                            <p className="mt-1 text-xs capitalize leading-relaxed text-muted-foreground">
                              {sectionsLine(paper)}
                            </p>
                            <p className="mt-2 text-xs capitalize leading-relaxed text-muted-foreground">
                              {paper.sections
                                .map((section) => `${section.kind} ${minutes(section.seconds)}`)
                                .join(' · ')}
                            </p>
                            <Link
                              href={`/exam/${paper.id}`}
                              className="mt-3 inline-flex items-center justify-center rounded-chip bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90"
                            >
                              Open Mock {variant.toUpperCase()}
                            </Link>
                          </article>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
        </section>

        <section aria-labelledby="rules-heading" className="mt-10 border-t border-border pt-6">
          <h2 id="rules-heading" className="text-sm font-semibold">
            The rules of the sitting
          </h2>
          <ul className="mt-2 max-w-2xl space-y-1.5 text-sm leading-relaxed text-muted-foreground">
            <li>The clock is per section. A finished section locks, and its leftover time is lost.</li>
            <li>
              There is no pause. Closing the tab keeps burning the clock; reopening resumes the
              sitting where the clock left it, with the answers you had written — that needs this
              browser&apos;s storage to be enabled.
            </li>
            <li>
              The answer key never reaches the browser. The paper is marked on the server when you
              finish, and the mark is kept in this browser — that needs this browser&apos;s storage
              to be enabled.
            </li>
            <li>
              A result is one sample, not a verdict. The readiness panel states its sample size and
              how far its estimate has been off, and says plainly when there is not enough history
              to judge it.
            </li>
          </ul>

          <h2 className="mt-6 text-sm font-semibold">How the score works</h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Every question is worth one point and the paper passes at 60%. The 200-point exams pass at
            120 and the 300-point exams pass at 180, and both are 60%. Dictation is marked at 80%
            of characters, because a written line with one character wrong is usually still the
            right line.
          </p>
        </section>

        <ExamHomePanels />
      </div>
    </div>
  );
}
