import type { Metadata } from "next";
import Link from "next/link";

import { PronunciationStudio } from "@/components/pronounce/PronunciationStudio";
import type { HskBand } from "@/content/schema";
import { getWords, getUnits } from "@/lib/content/load";
import { pickPracticeWords } from "@/lib/pronunciation/coach";
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: "Pronunciation studio",
  description:
    "Record a syllable and see the shape of your voice against the target tone. Scored in your browser.",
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
    { count: 12, bands: [band], seed, preferSingleSyllable: true },
  );

  const unitCount = getUnits(band).length;

  return (
    <>
      <div className={`mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12 ${displaySerif.variable}`}>
        <header className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">Voice coach</p>
          <h1 className="font-display text-display">Pronunciation studio</h1>
          <p className="max-w-2xl text-base leading-relaxed text-muted-foreground">
            Listen to a word, say it, and see the shape of your voice against the tone it should have. Set
            your voice range once and single syllables are scored against it; whole words are shown as shapes
            only, because connected speech is not yet scored accurately enough to grade. Everything is
            measured in this browser — no audio is uploaded and no score is invented.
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
          {band === 7 ? "7-9" : band} units. One- and two-syllable words only, so each syllable&apos;s shape
          can be shown honestly.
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
              It does not measure consonants, vowels or fluency, so this page only scores the tone
              shape.
            </li>
            <li>
              Syllables are split evenly across your recording, so a long pause between them can shift
              where one ends and the next begins.
            </li>
            <li>
              A single syllable is scored against your own voice range, and that is the one case where
              a grade is shown. Whole words are shown as shapes only: the last syllable softens in
              connected speech, so a number there would be wrong more often than right.
            </li>
            <li>
              The grades have not yet been checked against human teachers, so treat one as a guide,
              not a verdict.
            </li>
          </ul>
        </section>
      </div>
    </>
  );
}
