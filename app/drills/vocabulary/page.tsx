import type { Metadata } from "next";
import Link from "next/link";

import { MainNav } from "@/components/layout/main-nav";
import { VocabularyDrill } from "@/components/drills/VocabularyDrill";
import {
  VOCAB_LEVELS,
  generateVocab,
  safeVocabLevel,
  vocabCorpusSize,
  vocabCoverage,
  vocabOrderSource,
  type VocabLevel,
} from "@/lib/drills/vocab";
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: "Vocabulary · Dao",
  description:
    "Estimate how many of the first 500, 1,500, 4,000, 9,000 and 20,000 words you recognise, sampled by frequency and reported with its error.",
};

function parseLevel(raw: string | undefined): VocabLevel {
  const value = Number(raw);
  return safeVocabLevel(Number.isFinite(value) ? value : 500);
}

function parseSeed(raw: string | undefined): number {
  const value = Number(raw);
  return Number.isFinite(value) && value >= 1 ? Math.floor(value) : 1;
}

/**
 * Vocabulary size.
 *
 * The lexicon milestones are counts, and a count cannot be checked by reading a
 * list of nine thousand words. This samples by frequency, scales up, and says
 * how wide the answer is. It is the only honest way to put a number on "how
 * many words do I know", and the number it gives is narrower than the milestone
 * names it is measured against — which the page says rather than hides.
 */
export default async function VocabularyPage({
  searchParams,
}: {
  searchParams: Promise<{ level?: string; seed?: string }>;
}) {
  const { level: levelParam, seed: seedParam } = await searchParams;
  const level = parseLevel(levelParam);
  const seed = parseSeed(seedParam);

  const coverage = vocabCoverage(level);
  const corpus = vocabCorpusSize();
  const source = vocabOrderSource();
  const items = generateVocab({ level, seed });
  const first = coverage.slices[0]?.words ?? 0;
  const last = coverage.slices[coverage.slices.length - 1]?.words ?? 0;
  const sliceText =
    first === last
      ? first.toLocaleString("en")
      : `${first.toLocaleString("en")}–${last.toLocaleString("en")}`;
  const coverageNote = `Every one of the first ${level.toLocaleString(
    "en",
  )} words in the order has a dictionary sense, so all ${coverage.pool.toLocaleString(
    "en",
  )} can be asked. Each of the five slices holds ${sliceText} words, and every set takes four from each, so a set spans the whole range rather than the easiest end of it.`;

  const tab = (active: boolean) =>
    active
      ? "inline-flex rounded-chip border border-primary bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
      : "inline-flex rounded-chip border border-border bg-card px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-secondary hover:text-foreground";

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
              Vocabulary
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-2xl space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">How many words</p>
          <h1 className="font-display text-display">Vocabulary</h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            Word counts are the easiest claim to make and the hardest to check: nobody can be shown
            twenty thousand words, and a list you tick yourself measures confidence. This samples the
            frequency order instead — four words from each fifth of the range — and scales the
            answers up, with the error stated. A quarter of the guesses land right on four options,
            so the numbers here are corrected for that.
          </p>
        </header>

        <section aria-labelledby="level-heading" className="mt-6">
          <h2 id="level-heading" className="sr-only">
            Choose a level
          </h2>
          <ul className="flex flex-wrap gap-2">
            {VOCAB_LEVELS.map((entry) => {
              const active = entry === level;
              return (
                <li key={entry}>
                  <Link
                    href={`/drills/vocabulary?level=${entry}&seed=${seed}`}
                    aria-current={active ? "page" : undefined}
                    className={tab(active)}
                  >
                    First {entry.toLocaleString("en")}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{coverageNote}</p>

        <section aria-labelledby="drill-heading" className="mt-6">
          <h2 id="drill-heading" className="sr-only">
            Vocabulary size drill
          </h2>
          {items.length > 0 ? (
            <VocabularyDrill items={items} level={level} seed={seed} />
          ) : (
            <p className="rounded-chip border border-border bg-card p-4 text-sm text-muted-foreground">
              No words are available at this level yet.
            </p>
          )}
        </section>

        <section className="mt-10 border-t border-border pt-6">
          <h2 className="text-sm font-semibold">What this does not test</h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Recognising a sense is not using a word. You can match 尽管 to &ldquo;although&rdquo; and
            still not put it in a sentence, and no multiple-choice test can see that difference. Only{" "}
            <span className="font-medium text-foreground">lexicon.500</span> is stated as a
            recognition percentage, so it is the only one this can record; the rest it can only rule
            out.
          </p>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            The order itself comes from a 50,000-entry subtitle corpus, not from the syllabus:{" "}
            {source ? source.source : "the frequency feed has not been built in this checkout"}
            {source ? `, ${source.licence}` : ""}. {corpus.toLocaleString("en")} words survive that
            feed, which is why 20,000 can be measured at all — the syllabus list stopped at just over
            ten thousand. Two honest consequences: subtitles are dialogue, so spoken vocabulary is
            over-weighted against written; and{" "}
            {source ? source.stats.droppedWithoutGloss.toLocaleString("en") : "several thousand"}{" "}
            Chinese tokens in the source are phrases no dictionary glosses (这是, 我要), so they are
            dropped before ranking rather than asked with invented meanings. Answers recorded before
            the order changed are not counted: the ranks would be from a different ruler.
          </p>
          <nav aria-label="Related" className="mt-3 flex flex-wrap gap-2">
            <Link
              href="/drills/characters"
              className="rounded-chip border border-border px-3 py-1.5 text-sm hover:bg-muted"
            >
              Character drills
            </Link>
            <Link
              href="/read"
              className="rounded-chip border border-border px-3 py-1.5 text-sm hover:bg-muted"
            >
              Read with measured coverage
            </Link>
            <Link
              href="/atlas"
              className="rounded-chip border border-border px-3 py-1.5 text-sm hover:bg-muted"
            >
              See the atlas
            </Link>
          </nav>
        </section>
      </main>
    </div>
  );
}
