import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { MainNav } from '@/components/layout/main-nav';
import { ExamRunner } from '@/components/exam/ExamRunner';
import { HistoryPanel, ReadinessPanel } from '@/components/exam/ExamPanels';
import {
  buildPaper,
  PAPER_IDS,
  paperItemCount,
  paperSeconds,
  parsePaperId,
  toClientPaper,
} from '@/lib/exam/paper';
import { displaySerif } from '@/lib/fonts/display';

export function generateStaticParams() {
  return PAPER_IDS.map((paperId) => ({ paperId }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ paperId: string }>;
}): Promise<Metadata> {
  const { paperId } = await params;
  const parsed = parsePaperId(paperId);
  if (!parsed) return { title: 'Paper not found · Dao' };
  return {
    title: `${parsed.band === 1 ? 'HSK 1' : `HSK ${parsed.band}`} mock ${parsed.variant.toUpperCase()} · Dao`,
    description: `A fixed, timed mock paper at HSK ${parsed.band}, marked on the server against the 60% pass mark. Free and anonymous.`,
  };
}

function minutes(seconds: number): string {
  return `${Math.round(seconds / 60)} min`;
}

export default async function PaperPage({
  params,
}: {
  params: Promise<{ paperId: string }>;
}) {
  const { paperId } = await params;
  if (!parsePaperId(paperId)) notFound();

  const paper = buildPaper(paperId);
  const client = toClientPaper(paper);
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
            <li>
              <Link href="/exam" className="underline-offset-4 hover:underline">
                Mock papers
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="font-medium text-foreground">
              {paper.label}
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-2xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Fixed paper · {items} items · {minutes(seconds)}
          </p>
          <h1 className="font-display text-display">{paper.label}</h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            The same items on every request and every deploy. Scaled from the real paper&apos;s
            proportions: listening {paper.scaling.listening.ours} of{' '}
            {paper.scaling.listening.real}, reading {paper.scaling.reading.ours} of{' '}
            {paper.scaling.reading.real}
            {paper.scaling.writing.real > 0
              ? `, writing ${paper.scaling.writing.ours} of ${paper.scaling.writing.real}`
              : ', with no writing section at this band'}
            . The length is scaled; the 60% pass mark is not.
          </p>
        </header>

        <section aria-labelledby="paper-heading" className="mt-8">
          <h2 id="paper-heading" className="sr-only">
            The paper
          </h2>
          <ExamRunner paper={client} />
        </section>

        <section aria-labelledby="progress-heading" className="mt-8 space-y-4">
          <h2 id="progress-heading" className="text-sm font-semibold">
            Where this paper sits in your history
          </h2>
          <ReadinessPanel band={paper.band} />
          <HistoryPanel band={paper.band} />
        </section>

        <section aria-labelledby="honesty-heading" className="mt-8 border-t border-border pt-6">
          <h2 id="honesty-heading" className="text-sm font-semibold">
            What this paper is not
          </h2>
          <ul className="mt-2 max-w-2xl space-y-1 text-xs leading-relaxed text-muted-foreground">
            {paper.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
