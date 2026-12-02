import type { Metadata } from "next";
import Link from "next/link";

import { PlacementTest } from "@/components/placement/PlacementTest";
import type { HskBand } from "@/content/schema";
import {
  bandLabel,
  buildPlacementTest,
  DEMONSTRATED_ACCURACY,
  FLOOR_ACCURACY,
  PLACEMENT_DEFAULT_ITEMS,
} from "@/lib/placement/test";
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: "Placement",
};

const BANDS = [1, 2, 3, 4, 5, 6, 7] as const;

function parseBand(raw: string | undefined): HskBand {
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > 7) return 1;
  return value as HskBand;
}

export default async function PlacementPage({
  searchParams,
}: {
  searchParams: Promise<{ band?: string }>;
}) {
  const { band: bandParam } = await searchParams;
  const band = parseBand(bandParam);

  // Deterministic per band, so the first render is reproducible and the client
  // can fetch a new set with the next seed without a round trip to the page.
  const seed = band * 7919 + 1;
  const test = buildPlacementTest({
    startBand: band,
    maxItems: PLACEMENT_DEFAULT_ITEMS,
    seed,
  });

  const sampled = test.bands;
  const lowest = sampled[0] ?? 1;
  const highest = sampled[sampled.length - 1] ?? 1;

  return (
    <div className={`min-h-surface bg-background text-foreground ${displaySerif.variable}`}>
      <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            <li>
              <Link
                href="/hsk"
                className="rounded-chip underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                HSK spine
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="font-medium text-foreground">
              Placement
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-2xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Start here
          </p>
          <h1 className="font-display text-display">
            Find your HSK band
          </h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            This is a {PLACEMENT_DEFAULT_ITEMS}-item estimate, not an exam. You
            will see one word at a time and choose its English meaning. There is
            no feedback during the test: a placement test measures what you
            already know, so it does not teach the answers as it goes. Nothing
            is sent anywhere; the result is computed and kept in this browser.
          </p>
        </header>

        <nav aria-label="Choose your best guess" className="mt-6">
          <p className="text-sm font-medium">
            How much Mandarin do you already know?
          </p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {BANDS.map((entry) => {
              const active = entry === band;
              return (
                <li key={entry}>
                  <Link
                    href={`/placement?band=${entry}`}
                    aria-current={active ? "page" : undefined}
                    className={
                      active
                        ? "inline-flex rounded-chip border border-primary bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                        : "inline-flex rounded-chip border border-border bg-card px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                    }
                  >
                    {bandLabel(entry)}
                  </Link>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
            Pick your best guess, not a wish. The ladder always starts at{" "}
            {bandLabel(lowest)} and, from your choice, probes up to{" "}
            {bandLabel(highest)}. A complete beginner should choose HSK 1.
          </p>
        </nav>

        <section aria-labelledby="test-heading" className="mt-8">
          <h2 id="test-heading" className="sr-only">
            Placement test
          </h2>
          <PlacementTest key={band} test={test} band={band} />
        </section>

        <section
          aria-labelledby="estimate-heading"
          className="mt-10 border-t border-border pt-6"
        >
          <h2 id="estimate-heading" className="text-lg font-semibold">
            What the result means
          </h2>
          <div className="mt-2 space-y-3 text-sm leading-relaxed text-muted-foreground">
            <p>
              Your starting point is the highest band you demonstrated, at the
              first unit of that band — never an average of your scores. The
              report names the band, the unit and the exact count that decided
              it, so the arithmetic is always visible: for example HSK 3, unit
              1, 5 of 7 correct.
            </p>
            <p>
              A band is only recommended when you answered at least{" "}
              {Math.round(DEMONSTRATED_ACCURACY * 100)}% of that band&apos;s
              items correctly. The estimate stops at the first band below{" "}
              {Math.round(FLOOR_ACCURACY * 100)}%, so one strong band cannot
              carry you past a band you clearly failed. If you answer nothing,
              or no band reaches{" "}
              {Math.round(DEMONSTRATED_ACCURACY * 100)}%, the honest result is
              the HSK 1 floor rather than a guess upward.
            </p>
            <p>
              The estimated known-word count is chance-corrected and only gives
              full credit to bands at or below the demonstrated band. That is
              why 50% on a few HSK 3 words does not read as HSK 5 vocabulary.
            </p>
            <p>
              This test measures recognition of written vocabulary with four
              English options. It cannot measure speaking, tone production,
              listening, or handwriting. Treat the placement as a starting
              point and adjust after your first week if a unit feels too easy
              or too hard.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
