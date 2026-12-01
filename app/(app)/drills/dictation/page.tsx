import type { Metadata } from 'next';
import Link from 'next/link';

import { MainNav } from '@/components/layout/main-nav';
import { DictationDrill } from '@/components/drills/DictationDrill';
import type { HskBand } from '@/content/schema';
import {
  dictationCoverage,
  generateDictation,
} from '@/lib/drills/dictation';
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: 'Dictation · Dao',
  description:
    'Hear a line, write it, and find out whether you misheard it or cannot spell it. Character-level feedback for Mandarin listening.',
};

const BANDS = [1, 2, 3, 4, 5, 6, 7] as const;
const ITEM_COUNT = 6;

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

export default async function DictationPage({
  searchParams,
}: {
  searchParams: Promise<{ band?: string; seed?: string }>;
}) {
  const { band: bandParam, seed: seedParam } = await searchParams;
  const band = parseBand(bandParam);
  const seed = Number.isFinite(Number(seedParam)) && Number(seedParam) > 0 ? Number(seedParam) : 1;

  const items = generateDictation({ band, count: ITEM_COUNT, seed });
  const coverage = dictationCoverage(band);

  return (
    <div className={`min-h-screen bg-background ${displaySerif.variable}`}>
      <MainNav />
      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            <li>
              <Link href="/drills" className="underline-offset-4 hover:underline">
                Drills
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="font-medium text-foreground">
              Dictation
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-2xl space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Listen · write · correct
          </p>
          <h1 className="font-display text-display">Dictation</h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            One line of speech at a time, from the dialogues the course teaches. Write what you
            hear, and the grading separates the two things that go wrong: you heard something
            different, or you heard it and could not spell it. Those need different practice, and a
            single percentage hides which one you did.
          </p>
        </header>

        <section aria-labelledby="bands-heading" className="mt-6">
          <h2 id="bands-heading" className="sr-only">
            Choose a band
          </h2>
          <ul className="flex flex-wrap gap-2">
            {BANDS.map((entry) => {
              const active = entry === band;
              return (
                <li key={entry}>
                  <Link
                    href={`/drills/dictation?band=${entry}&seed=${seed}`}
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

        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
          {coverage.lines} lines in {BAND_LABELS[band]} can be dictated, from 3 to{' '}
          {coverage.longest} characters. A set walks from shorter to longer, because holding twelve
          characters in memory is a different task from holding four.
        </p>

        <section aria-labelledby="drill-heading" className="mt-8">
          <h2 id="drill-heading" className="sr-only">
            Dictation drill
          </h2>
          <DictationDrill items={items} band={band} label={BAND_LABELS[band]!} />
        </section>

        <section className="mt-8 border-t border-border pt-6">
          <h2 className="text-sm font-semibold">Why this exercise</h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Reading trains you to recognise words you can see; dictation removes the support and
            asks for the sound alone. It is also the only exercise that exposes the difference
            between a listening problem and a spelling problem, which is why the feedback here
            separates them. Two or three lines a day is enough — it is dense.
          </p>
          <nav aria-label="Related" className="mt-3 flex flex-wrap gap-2">
            <Link
              href={`/drills/listening?band=${band}`}
              className="rounded-chip border border-border px-3 py-1.5 text-sm hover:bg-muted"
            >
              Listening drill
            </Link>
            <Link
              href="/read"
              className="rounded-chip border border-border px-3 py-1.5 text-sm hover:bg-muted"
            >
              Read at your level
            </Link>
          </nav>
        </section>
      </main>
    </div>
  );
}
