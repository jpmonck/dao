import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { ReadingText } from '@/components/reading/ReadingText';
import { readText, textBand } from '@/lib/reading/corpus';
import { READING_BANDS, isReadingBand } from '@/lib/reading/shared';

function parseBand(raw: string | string[] | undefined): number | null {
  const value = Number(Array.isArray(raw) ? raw[0] : raw);
  return isReadingBand(value) ? value : null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const view = readText(id, 1);
  return {
    title: view ? `${view.text.title}` : 'Reading',
    description: view?.text.setting ?? 'A dialogue from the Dao reading library.',
    // The band is a view of one text (?band=3), not a different page: the
    // canonical address carries the text id only, or five band variants of
    // every reading compete with each other in an index.
    alternates: { canonical: `/read/${id}` },
  };
}

export default async function ReadTextPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ band?: string | string[] }>;
}) {
  const { id } = await params;
  const { band: rawBand } = await searchParams;
  // No `?band=` means the text's own band, not Band 1: opening a Band 7 essay
  // at Band 1 shows a reader 60% coverage and calls it a vocabulary exercise.
  const authored = textBand(id);
  if (authored === null) notFound();
  const band = parseBand(rawBand) ?? authored;
  const view = readText(id, band);
  if (!view) notFound();

  return (
    <div className="min-h-surface bg-background">
      <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
        <nav aria-label="Breadcrumb" className="mb-4">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            <li>
              <Link href="/read" className="underline-offset-4 hover:underline">
                Read
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="truncate font-medium text-foreground">
              {view.text.title}
            </li>
          </ol>
        </nav>

        <ReadingText view={view} band={band} />

        <nav aria-label="Change level" className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">Read this at:</span>
          {READING_BANDS.map((option) => (
            <Link
              key={option}
              href={`/read/${id}?band=${option}`}
              className={`rounded-chip border px-2 py-0.5 text-xs font-medium tabular-nums ${
                option === band
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border hover:bg-muted'
              }`}
            >
              {option === 7 ? '7–9' : option}
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}
