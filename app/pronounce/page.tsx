import type { Metadata } from "next";
import Link from "next/link";

import { PronunciationStudio } from "@/components/pronounce/PronunciationStudio";
import type { HskBand } from "@/content/schema";
import { getWords, getUnits } from "@/lib/content/load";
import { pickPracticeWords } from "@/lib/pronunciation/coach";

export const metadata: Metadata = {
  title: "Pronunciation studio | Dao",
  description:
    "Record a word and see your own pitch contour against the target tone. Scored in your browser.",
};

const BANDS = [1, 2, 3, 4, 5, 6, 7] as const;

function parseBand(value: string | undefined): HskBand {
  const parsed = Number(value);
  if (BANDS.includes(parsed as (typeof BANDS)[number])) return parsed as HskBand;
  return 1;
}

export default async function PronouncePage({
  searchParams,
}: {
  searchParams: Promise<{ band?: string; seed?: string }>;
}) {
  const { band: bandQuery, seed: seedQuery } = await searchParams;
  const band = parseBand(bandQuery);
  const seed = Number.isFinite(Number(seedQuery)) ? Math.floor(Number(seedQuery)) : 7;

  const words = pickPracticeWords(
    getWords(band).map((word) => ({
      hanzi: word.hanzi,
      pinyin: word.pinyin,
      meanings: word.meanings,
      tones: word.tones,
      band: word.band,
    })),
    { count: 12, bands: [band], seed },
  );

  const unitCount = getUnits(band).length;

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-primary">Voice coach</p>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Pronunciation studio</h1>
        <p className="max-w-2xl text-base leading-relaxed text-muted-foreground">
          Listen to a word, say it, and see your own pitch contour against the tone it should have. The
          score comes from your recording, measured in this browser — no audio is uploaded and no score is
          invented.
        </p>
      </header>

      <nav aria-label="Band" className="mt-5 flex flex-wrap gap-2">
        {BANDS.map((candidate) => (
          <Link
            key={candidate}
            href={`/pronounce?band=${candidate}`}
            aria-current={candidate === band ? "page" : undefined}
            className={
              candidate === band
                ? "rounded-full bg-primary px-3 py-1 text-sm font-medium text-primary-foreground"
                : "rounded-full border border-border px-3 py-1 text-sm font-medium transition-colors hover:bg-accent"
            }
          >
            {candidate === 7 ? "HSK 7-9" : `HSK ${candidate}`}
          </Link>
        ))}
      </nav>

      <p className="mt-2 text-xs text-muted-foreground">
        {words.length} practice words drawn from {unitCount} HSK{" "}
        {band === 7 ? "7-9" : band} units. One- and two-syllable words only, so the contour can be split
        per syllable honestly.
      </p>

      <div className="mt-6">
        <PronunciationStudio words={words} />
      </div>

      <section aria-labelledby="limits-heading" className="mt-10 border-t border-border pt-6">
        <h2 id="limits-heading" className="text-sm font-semibold">
          What this does and does not measure
        </h2>
        <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
          <li>It measures tone shape: level, rising, dipping, falling.</li>
          <li>
            It does not measure consonants, vowels, or fluency. Those need a speech recogniser; the
            segmental scorer is available to signed-in learners via the pronunciation API.
          </li>
          <li>
            Syllable boundaries are split evenly across your recording rather than force-aligned, so a
            long pause between syllables can shift the slices.
          </li>
          <li>
            Thresholds are provisional and not yet calibrated against human raters. Treat the score as a
            screening signal.
          </li>
        </ul>
      </section>
    </main>
  );
}
