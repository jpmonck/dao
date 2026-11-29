import type { Metadata } from 'next';
import Link from 'next/link';

import { MainNav } from '@/components/layout/main-nav';
import { SpeakingDrill } from '@/components/drills/SpeakingDrill';
import type { HskBand } from '@/content/schema';
import { generateSpeaking, speakingCoverage } from '@/lib/drills/speaking-prompts';
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: 'Say it · Dao',
  description:
    'Read a line aloud and find out whether a speech recogniser heard it. Sentence-level intelligibility practice, with the limits stated plainly.',
};

const BANDS = [1, 2, 3, 4, 5, 6, 7] as const;
const PROMPT_COUNT = 6;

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

export default async function SpeakingPage({
  searchParams,
}: {
  searchParams: Promise<{ band?: string; seed?: string }>;
}) {
  const { band: bandParam, seed: seedParam } = await searchParams;
  const band = parseBand(bandParam);
  const seed = Number.isFinite(Number(seedParam)) && Number(seedParam) > 0 ? Number(seedParam) : 1;

  const prompts = generateSpeaking({ band, count: PROMPT_COUNT, seed });
  const coverage = speakingCoverage(band);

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
              Say it
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-2xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Speaking · production
          </p>
          <h1 className="font-display text-display">Say it</h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            Read a line from the course aloud. The browser transcribes you, and the transcript is
            compared with what you were reading. If the recogniser resolves your sentence into the
            right characters, a person probably would too.
          </p>
          <div className="rounded-chip border border-border bg-card p-4">
            <p className="text-sm font-medium">What this does and does not measure</p>
            <ul className="mt-2 space-y-1 text-sm leading-relaxed text-muted-foreground">
              <li>
                <span className="font-medium text-foreground">It measures intelligibility.</span> A
                recogniser is doing what a listener does: turning sound into words. Failing it is
                real evidence that something in your delivery was not clear.
              </li>
              <li>
                <span className="font-medium text-foreground">It does not measure tone accuracy.</span>{' '}
                A recogniser will happily accept a flat third tone if context carries it. Tones are
                scored from your own pitch contour in the{' '}
                <Link href="/pronounce" className="underline underline-offset-4 hover:text-foreground">
                  pronunciation studio
                </Link>
                .
              </li>
              <li>
                <span className="font-medium text-foreground">It does not measure fluency.</span> To
                self-assess that, the drill asks you three questions afterwards, and stores your
                answer as your answer.
              </li>
            </ul>
          </div>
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
                    href={`/drills/speaking?band=${entry}&seed=${seed}`}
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
          {coverage.lines} lines in {BAND_LABELS[band]} are short enough to say in one breath, from{' '}
          {coverage.shortest} to {coverage.longest} characters. A set walks from short to long.
        </p>

        <section aria-labelledby="drill-heading" className="mt-8">
          <h2 id="drill-heading" className="sr-only">
            Speaking drill
          </h2>
          <SpeakingDrill prompts={prompts} band={band} label={BAND_LABELS[band]!} />
        </section>

        <section className="mt-8 border-t border-border pt-6">
          <h2 className="text-sm font-semibold">Why read aloud at all</h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Reading aloud connects the written form, the sound, and the muscle memory of saying it.
            It is not conversation — nobody has to understand you in a new way — but it is the
            bridge between recognising a sentence and owning it. When the recogniser starts
            accepting whole lines first time, move to the scripted tutors, where the reply is not
            printed for you.
          </p>
          <nav aria-label="Related" className="mt-3 flex flex-wrap gap-2">
            <Link
              href="/tutors"
              className="rounded-chip border border-border px-3 py-1.5 text-sm hover:bg-muted"
            >
              Scripted tutors
            </Link>
            <Link
              href={`/drills/dictation?band=${band}`}
              className="rounded-chip border border-border px-3 py-1.5 text-sm hover:bg-muted"
            >
              Dictation
            </Link>
            <Link
              href="/pronounce"
              className="rounded-chip border border-border px-3 py-1.5 text-sm hover:bg-muted"
            >
              Pronunciation studio
            </Link>
          </nav>
        </section>
      </main>
    </div>
  );
}
