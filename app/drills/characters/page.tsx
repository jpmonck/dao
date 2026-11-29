import type { Metadata } from "next";
import Link from "next/link";

import { MainNav } from "@/components/layout/main-nav";
import { DecompositionDrill } from "@/components/drills/DecompositionDrill";
import { RecognitionDrill } from "@/components/drills/RecognitionDrill";
import type { HskBand } from "@/content/schema";
import {
  decomposeCoverage,
  generateDecompose,
  generateRead,
  readCoverage,
} from "@/lib/drills/script";
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: "Characters · Dao",
  description:
    "Read a character for its sound and its sense, or take an unseen one apart. The two halves of character literacy, measured separately.",
};

const BANDS = [1, 2, 3, 4, 5, 6, 7] as const;

const BAND_LABELS: Record<number, string> = {
  1: "HSK 1",
  2: "HSK 2",
  3: "HSK 3",
  4: "HSK 4",
  5: "HSK 5",
  6: "HSK 6",
  7: "HSK 7–9",
};

function parseBand(raw: string | undefined): HskBand {
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > 7) return 1;
  return value as HskBand;
}

function parseSeed(raw: string | undefined): number {
  const value = Number(raw);
  return Number.isFinite(value) && value >= 1 ? Math.floor(value) : 1;
}

/**
 * Two character tests.
 *
 * They are separate because they measure different things and fail in different
 * ways. Reading a character is recognition; taking one apart is the skill that
 * makes the next thousand characters cheaper than the last hundred.
 */
export default async function CharactersDrillPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; band?: string; seed?: string }>;
}) {
  const { mode: modeParam, band: bandParam, seed: seedParam } = await searchParams;
  const mode = modeParam === "decompose" ? "decompose" : "read";
  const band = parseBand(bandParam);
  const seed = parseSeed(seedParam);

  const read = readCoverage(band);
  const decompose = decomposeCoverage();
  const readItems = mode === "read" ? generateRead({ band, seed }) : [];
  const decomposeItems = mode === "decompose" ? generateDecompose({ seed }) : [];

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
              Characters
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-2xl space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Recognise · take apart
          </p>
          <h1 className="font-display text-display">Characters</h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            Twenty thousand characters are not learned one at a time. First you recognise a
            character by its sound and its sense; then you learn to see the parts, so the next one
            is a recombination rather than a new picture. These are two tests, because a learner can
            be good at one and stuck on the other, and the fix is different.
          </p>
        </header>

        <section aria-labelledby="mode-heading" className="mt-6">
          <h2 id="mode-heading" className="sr-only">
            Choose a test
          </h2>
          <ul className="flex flex-wrap gap-2">
            <li>
              <Link href={`/drills/characters?mode=read&band=${band}&seed=${seed}`} className={tab(mode === "read")}>
                Recognise
              </Link>
            </li>
            <li>
              <Link href={`/drills/characters?mode=decompose&seed=${seed}`} className={tab(mode === "decompose")}>
                Take apart
              </Link>
            </li>
          </ul>
        </section>

        {mode === "read" ? (
          <>
            <section aria-labelledby="band-heading" className="mt-4">
              <h2 id="band-heading" className="sr-only">
                Choose a band
              </h2>
              <ul className="flex flex-wrap gap-2">
                {BANDS.map((entry) => {
                  const active = entry === band;
                  return (
                    <li key={entry}>
                      <Link
                        href={`/drills/characters?mode=read&band=${entry}&seed=${seed}`}
                        aria-current={active ? "page" : undefined}
                        className={
                          active
                            ? "inline-flex rounded-chip border border-primary bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
                            : "inline-flex rounded-chip border border-border bg-card px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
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
              {read.pool} characters at {BAND_LABELS[band]} are words on their own, so they have a
              reading and a taught sense to test. Sets walk the frequency order, so five sets cover
              five different blocks rather than redrawing the easiest characters.
            </p>
            <section aria-labelledby="drill-heading" className="mt-6">
              <h2 id="drill-heading" className="sr-only">
                Character reading drill
              </h2>
              {readItems.length > 0 ? (
                <RecognitionDrill
                  items={readItems}
                  band={band}
                  label={BAND_LABELS[band]!}
                  seed={seed}
                />
              ) : (
                <p className="rounded-chip border border-border bg-card p-4 text-sm text-muted-foreground">
                  No characters are available for this band yet.
                </p>
              )}
            </section>
          </>
        ) : (
          <>
            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
              Characters are drawn from {decompose.pool.toLocaleString("en")} characters in HSK 3–6
              that have a named meaning part; {decompose.withSound.toLocaleString("en")} of them
              also have a component that genuinely predicts the sound, and only those are asked the
              second question. The characters are not ones you have studied here, which is the
              point: the test is whether the parts transfer.
            </p>
            <section aria-labelledby="decompose-heading" className="mt-6">
              <h2 id="decompose-heading" className="sr-only">
                Character decomposition drill
              </h2>
              {decomposeItems.length > 0 ? (
                <DecompositionDrill items={decomposeItems} seed={seed} />
              ) : (
                <p className="rounded-chip border border-border bg-card p-4 text-sm text-muted-foreground">
                  The decomposition data is not available yet.
                </p>
              )}
            </section>
          </>
        )}

        <section className="mt-10 border-t border-border pt-6">
          <h2 className="text-sm font-semibold">What this does not test</h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Neither test asks you to say anything out loud, so neither can tell you whether your
            pronunciation is right. Recognition and production come apart: you can read 2,000
            characters and be unable to write fifty. The atlas keeps those as separate milestones
            for exactly that reason, and the writing ones are measured by dictation instead.
          </p>
          <nav aria-label="Related" className="mt-3 flex flex-wrap gap-2">
            <Link
              href={`/drills/dictation?band=${band}`}
              className="rounded-chip border border-border px-3 py-1.5 text-sm hover:bg-muted"
            >
              Dictation
            </Link>
            <Link
              href={`/drills/listening?band=${band}`}
              className="rounded-chip border border-border px-3 py-1.5 text-sm hover:bg-muted"
            >
              Listening drill
            </Link>
            <Link
              href="/characters"
              className="rounded-chip border border-border px-3 py-1.5 text-sm hover:bg-muted"
            >
              Browse every character
            </Link>
          </nav>
        </section>
      </main>
    </div>
  );
}
