import type { Metadata } from 'next';
import Link from 'next/link';

import { MainNav } from '@/components/layout/main-nav';
import { PaperRunner } from '@/components/exam/PaperRunner';
import type { HskBand } from '@/content/schema';
import { buildPaper, paperItemCount, paperSeconds } from '@/lib/exam/paper';
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: 'Practice exam · Dao',
  description:
    'A timed listening, reading and writing paper built from the course, scored against the real exam’s 60% pass mark. Assembled, not licensed.',
};

const BANDS = [1, 2, 3, 4, 5, 6, 7] as const;

const BAND_LABELS: Record<number, string> = {
  1: 'HSK 1',
  2: 'HSK 2',
  3: 'HSK 3',
  4: 'HSK 4',
  5: 'HSK 5',
  6: 'HSK 6',
  7: 'HSK 7–9',
};

function parseBand(raw: string | undefined): HskBand {
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > 7) return 1;
  return value as HskBand;
}

function minutes(seconds: number): string {
  return `${Math.round(seconds / 60)} min`;
}

export default async function ExamPage({
  searchParams,
}: {
  searchParams: Promise<{ band?: string; seed?: string }>;
}) {
  const { band: bandParam, seed: seedParam } = await searchParams;
  const band = parseBand(bandParam);
  const seed = Number.isFinite(Number(seedParam)) && Number(seedParam) > 0 ? Number(seedParam) : 1;

  const paper = buildPaper({ band, seed });
  const items = paperItemCount(paper);
  const seconds = paperSeconds(paper);

  return (
    <div className={`min-h-screen bg-background ${displaySerif.variable}`}>
      <MainNav />
      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            <li>
              <Link href="/plan" className="underline-offset-4 hover:underline">
                Plan
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="font-medium text-foreground">
              Practice exam
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-2xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Timed · scored · diagnosed
          </p>
          <h1 className="font-display text-display">Practice paper</h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            A timed practice paper ({items} items, about {minutes(seconds)}) in the exam&apos;s
            three skills, assembled from material this course teaches: listening, reading, and
            writing. It gives no feedback until the end, and it is marked against the real pass
            mark of 60%.
          </p>
          <p className="text-sm leading-relaxed text-muted-foreground">
            It is not an official paper. There is no licensed past paper here, the item counts are
            smaller than the real test, and the picture tasks are absent. What it gives you is an
            honest reading of where you are weak, which is the only thing a practice paper is for.
          </p>
        </header>

        <section aria-labelledby="band-heading" className="mt-6">
          <h2 id="band-heading" className="sr-only">
            Choose a band
          </h2>
          <ul className="flex flex-wrap gap-2">
            {BANDS.map((entry) => {
              const active = entry === band;
              return (
                <li key={entry}>
                  <Link
                    href={`/exam?band=${entry}&seed=${seed}`}
                    aria-current={active ? 'page' : undefined}
                    className={
                      active
                        ? 'inline-flex rounded-chip border border-primary bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground'
                        : 'inline-flex rounded-chip border border-border bg-card px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-secondary hover:text-foreground'
                    }
                  >
                    {BAND_LABELS[entry]}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        <p className="mt-3 text-xs text-muted-foreground">
          {BAND_LABELS[band]}: {items} items, about {minutes(seconds)}.
        </p>

        <section aria-labelledby="paper-heading" className="mt-8">
          <h2 id="paper-heading" className="sr-only">
            The paper
          </h2>
          <PaperRunner paper={paper} />
        </section>

        <section className="mt-10 border-t border-border pt-6">
          <h2 className="text-sm font-semibold">How the score works</h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Every item is worth one point and the paper passes at 60%. That is not an arbitrary
            number: the 200-point exams pass at 120 and the 300-point exams pass at 180, and both
            are 60%. Dictation items are marked at 80% of characters, because a written line with
            one character wrong is usually still the right line.
          </p>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            The report names your weakest section and sends you to the drill that trains it. That is
            the whole point: a score you cannot act on is just a mood.
          </p>
        </section>
      </main>
    </div>
  );
}
