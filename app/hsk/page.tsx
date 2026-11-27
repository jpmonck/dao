import type { Metadata } from "next";
import Link from "next/link";

import { getSpineStats } from "@/lib/content/load";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "HSK spine | Dao",
  description:
    "Browse the seven bands of the 2025 HSK syllabus, from HSK 1 to HSK 7-9.",
};

const numberFormat = new Intl.NumberFormat("en-US");

const BAND_NOTES: Record<number, string> = {
  1: "Greetings, numbers, family and everyday objects. Start here.",
  2: "Daily routines, food, shopping and simple descriptions.",
  3: "School, work, travel and connected sentences.",
  4: "Opinions, plans and longer conversations on familiar topics.",
  5: "Abstract ideas, news and professional settings.",
  6: "Nuance, idiom and extended discussion.",
  7: "Advanced reading, writing and translation across academic and professional texts.",
};

const BAND_SLUGS: Record<number, string> = {
  1: "1",
  2: "2",
  3: "3",
  4: "4",
  5: "5",
  6: "6",
  7: "7-9",
};

export default function HskOverviewPage() {
  const stats = getSpineStats();

  const totals = [
    { label: "Words", value: stats.words },
    { label: "Characters", value: stats.characters },
    { label: "Grammar points", value: stats.grammar },
    { label: "Units", value: stats.units },
  ];

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
        <header className="max-w-2xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            HSK 3.0 / 2025 syllabus
          </p>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            The HSK spine
          </h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            Seven bands, 175 short units. Every unit pairs a small word set with
            the grammar and listening practice needed to use it.
          </p>
        </header>

        <section aria-labelledby="spine-totals" className="mt-8">
          <h2 id="spine-totals" className="sr-only">
            Syllabus totals
          </h2>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {totals.map((total) => (
              <div
                key={total.label}
                className="rounded-lg border border-border bg-card p-3"
              >
                <dt className="text-xs text-muted-foreground">{total.label}</dt>
                <dd className="mt-1 text-xl font-semibold tabular-nums">
                  {numberFormat.format(total.value)}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
            Data comes from the official 2025 HSK syllabus plus CC-CEDICT and
            Unihan.
          </p>
        </section>

        <section aria-labelledby="bands-heading" className="mt-10">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="bands-heading" className="text-xl font-semibold">
              Bands
            </h2>
            <p className="text-sm text-muted-foreground">
              Begin with HSK 1, then move up when a band feels easy.
            </p>
          </div>

          <ul className="mt-4 grid gap-4 sm:grid-cols-2">
            {stats.bands.map((band) => {
              const isStartingPoint = band.band === 1;
              return (
                <li key={band.band}>
                  <article
                    className={cn(
                      "flex h-full flex-col rounded-xl border bg-card p-5",
                      isStartingPoint ? "border-primary" : "border-border",
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <h3 className="text-lg font-semibold">{band.label}</h3>
                        {isStartingPoint ? (
                          <span className="inline-block rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
                            Start here
                          </span>
                        ) : null}
                      </div>
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                        {band.targetMinutes} min lessons
                      </span>
                    </div>

                    <p className="mt-2 text-sm leading-snug text-muted-foreground">
                      {BAND_NOTES[band.band]}
                    </p>

                    <dl className="mt-4 grid grid-cols-2 gap-x-2 gap-y-2 text-sm">
                      <div>
                        <dt className="text-xs text-muted-foreground">Words</dt>
                        <dd className="font-semibold tabular-nums">
                          {numberFormat.format(band.words)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Units</dt>
                        <dd className="font-semibold tabular-nums">
                          {numberFormat.format(band.units)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Characters
                        </dt>
                        <dd className="font-semibold tabular-nums">
                          {numberFormat.format(band.characters)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Grammar points
                        </dt>
                        <dd className="font-semibold tabular-nums">
                          {numberFormat.format(band.grammar)}
                        </dd>
                      </div>
                    </dl>

                    <div className="mt-4">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-medium">Progress</span>
                        <span className="text-xs text-muted-foreground">
                          Not tracked yet
                        </span>
                      </div>
                      <div
                        aria-hidden="true"
                        className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-secondary"
                      />
                      <p className="mt-1.5 text-xs leading-snug text-muted-foreground">
                        Unit completion is not recorded yet, so no progress is
                        shown.
                      </p>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {numberFormat.format(band.units)} units,{" "}
                        {numberFormat.format(band.words)} words
                      </span>
                      <Link
                        href={`/hsk/${BAND_SLUGS[band.band]}`}
                        className={cn(
                          "inline-flex items-center rounded-md px-3 py-2 text-sm font-medium transition-colors",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                          isStartingPoint
                            ? "bg-primary text-primary-foreground hover:bg-primary/90"
                            : "border border-border bg-card hover:bg-secondary",
                        )}
                      >
                        {isStartingPoint ? "Start HSK 1" : "Browse units"}
                      </Link>
                    </div>
                  </article>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </main>
  );
}
