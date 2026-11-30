import type { Metadata } from 'next';
import Link from 'next/link';

import { MainNav } from '@/components/layout/main-nav';
import { ReadingQueue } from '@/components/reading/ReadingQueue';
import { corpusSize, readingTable } from '@/lib/reading/corpus';
import { READING_BANDS, bandLabel } from '@/lib/reading/shared';
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: 'Read · Dao',
  description:
    'Every dialogue and graded reading piece in the course, measured against the HSK vocabulary of your band, so you only see text you can actually read.',
};

export default function ReadPage() {
  const entries = readingTable();
  const size = corpusSize();

  return (
    <div className={`min-h-screen bg-background ${displaySerif.variable}`}>
      <MainNav />
      <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            <li>
              <Link href="/hsk" className="underline-offset-4 hover:underline">
                HSK spine
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="font-medium text-foreground">
              Read
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-2xl space-y-3">
          <h1 className="font-display text-display">Reading at your level</h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            {size.dialogues} dialogues and {size.graded} graded pieces, {size.characters.toLocaleString("en-US")}{' '}
            characters, written for this course. Each one is measured against the{' '}
            {size.words.toLocaleString("en-US")} words in the HSK lexicon: the share of running words you
            would already know. Text you understand 95% of is input; text you understand less of is
            homework.
          </p>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Below HSK 3 almost nothing native is readable, so this library is the graded kind: made
            to be read, level by level. Native material is on{' '}
            <Link href="/immerse" className="underline underline-offset-4 hover:text-foreground">
              Immerse
            </Link>
            .
          </p>
        </header>

        <ReadingQueue entries={entries} />

        <section aria-labelledby="bands-heading" className="mt-12 border-t border-border pt-8">
          <h2 id="bands-heading" className="text-sm font-semibold">
            What the bands mean here
          </h2>
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
            {READING_BANDS.map((band) => (
              <div key={band} className="rounded-chip border border-border bg-card px-3 py-2">
                <dt className="font-medium">{bandLabel(band)}</dt>
                <dd className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  {band === 1
                    ? '300 words. Short, slow, transactional dialogues.'
                    : band <= 3
                      ? 'Everyday life, opinions, plans. Still authored, still controlled.'
                      : band <= 6
                        ? 'Abstract topics, news register, longer turns.'
                        : 'Literary and formal material, where the syllabus stops.'}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </main>
    </div>
  );
}
