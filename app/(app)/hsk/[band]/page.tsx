import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BandRail } from "@/components/hsk/BandRail";
import { LocalBandProgress } from "@/components/hsk/LocalBandProgress";
import { UnitCard } from "@/components/hsk/UnitCard";
import type { HskBand } from "@/content/schema";
import { getSpineStats, getUnitSummaries } from "@/lib/content/load";
import { displaySerif } from "@/lib/fonts/display";

const BAND_SLUGS = ["1", "2", "3", "4", "5", "6", "7-9"] as const;

const BAND_SUMMARIES: Record<number, string> = {
  1: "The starting band: greetings, numbers, family and everyday objects.",
  2: "Daily routines, food, shopping and simple descriptions.",
  3: "School, work, travel and connected sentences.",
  4: "Opinions, plans and longer conversations on familiar topics.",
  5: "Abstract ideas, news and professional settings.",
  6: "Nuance, idiom and extended discussion.",
  7: "Advanced reading, writing and translation across academic and professional texts.",
};

const numberFormat = new Intl.NumberFormat("en-US");

function bandSlug(band: number): string {
  return band === 7 ? "7-9" : String(band);
}

function parseBandSlug(slug: string): HskBand | null {
  switch (slug) {
    case "1":
      return 1;
    case "2":
      return 2;
    case "3":
      return 3;
    case "4":
      return 4;
    case "5":
      return 5;
    case "6":
      return 6;
    case "7-9":
      return 7;
    default:
      return null;
  }
}

export function generateStaticParams() {
  return BAND_SLUGS.map((band) => ({ band }));
}

/**
 * A band page is the landing page for "HSK 1 lessons" in a search box, so it
 * says which band it is, what the band contains, and how much of it is free
 * (all of it) — rather than inheriting the root title like every other band.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ band: string }>;
}): Promise<Metadata> {
  const { band: slug } = await params;
  const band = parseBandSlug(slug);
  if (!band) return { title: "Band not found" };

  const label = band === 7 ? "HSK 7-9" : `HSK ${band}`;
  const summary = BAND_SUMMARIES[band] ?? "";
  const units = getUnitSummaries(band);
  const title = `${label} lessons — ${units.length} units, free`;
  const description = `${label}: ${units.length} units, ${numberFormat.format(
    getSpineStats().bands.find((entry) => entry.band === band)?.words ?? 0,
  )} words. ${summary} Every unit is free: recorded dialogue, grammar, drills and review.`;

  return {
    title,
    description,
    alternates: { canonical: `/hsk/${bandSlug(band)}` },
    openGraph: { type: "website", title, description, url: `/hsk/${bandSlug(band)}` },
  };
}

export default async function HskBandPage({
  params,
}: {
  params: Promise<{ band: string }>;
}) {
  const { band: slug } = await params;
  const band = parseBandSlug(slug);
  if (!band) notFound();

  const stats = getSpineStats();
  const bandStats = stats.bands.find((entry) => entry.band === band);
  if (!bandStats) notFound();

  const units = getUnitSummaries(band);
  const railBands = stats.bands.map((entry) => ({
    band: entry.band,
    label: entry.label,
    href: `/hsk/${bandSlug(entry.band)}`,
    words: entry.words,
    units: entry.units,
  }));

  const previousBand = band > 1 ? ((band - 1) as HskBand) : null;
  const nextBand = band < 7 ? ((band + 1) as HskBand) : null;

  return (
    <div className={`min-h-surface bg-background text-foreground ${displaySerif.variable}`}>
      <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            <li>
              <Link
                href="/hsk"
                className="rounded-chip underline-offset-4 hover:underline hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                HSK spine
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="font-medium text-foreground">
              {bandStats.label}
            </li>
          </ol>
        </nav>

        <BandRail bands={railBands} activeBand={band} className="mt-6" />

        <header className="mt-8 max-w-2xl space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Band {band === 7 ? "7-9" : band} of 7
          </p>
          <h1 className="font-display text-display">
            {bandStats.label}
          </h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            {BAND_SUMMARIES[band]}
          </p>
        </header>

        <dl className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-chip border border-border bg-card p-3">
            <dt className="text-xs text-muted-foreground">Words</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums">
              {numberFormat.format(bandStats.words)}
            </dd>
          </div>
          <div className="rounded-chip border border-border bg-card p-3">
            <dt className="text-xs text-muted-foreground">Characters</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums">
              {numberFormat.format(bandStats.characters)}
            </dd>
          </div>
          <div className="rounded-chip border border-border bg-card p-3">
            <dt className="text-xs text-muted-foreground">Grammar points</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums">
              {numberFormat.format(bandStats.grammar)}
            </dd>
          </div>
          <div className="rounded-chip border border-border bg-card p-3">
            <dt className="text-xs text-muted-foreground">Units</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums">
              {numberFormat.format(bandStats.units)}
            </dd>
          </div>
        </dl>

        <LocalBandProgress
          units={units.map((unit) => ({ id: unit.id, index: unit.index, title: unit.title }))}
        />

        <section aria-labelledby="units-heading" className="mt-10">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="units-heading" className="text-xl font-semibold">
              Units
            </h2>
            <p className="text-sm text-muted-foreground">
              {numberFormat.format(units.length)} units, about{" "}
              {bandStats.targetMinutes} minutes each
            </p>
          </div>

          {units.length > 0 ? (
            <ul className="mt-4 grid gap-4 sm:grid-cols-2">
              {units.map((unit) => (
                <UnitCard key={unit.id} unit={unit} />
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-muted-foreground">
              No units have been recorded for this band yet.
            </p>
          )}
        </section>

        <nav
          aria-label="Previous and next band"
          className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-6"
        >
          {previousBand ? (
            <Link
              href={`/hsk/${bandSlug(previousBand)}`}
              className="inline-flex items-center gap-2 rounded-chip border border-border bg-card px-3 py-2 text-sm font-medium transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <span aria-hidden="true">&larr;</span>
              <span>
                Previous band: HSK {previousBand === 7 ? "7-9" : previousBand}
              </span>
            </Link>
          ) : (
            <span aria-hidden="true" />
          )}

          {nextBand ? (
            <Link
              href={`/hsk/${bandSlug(nextBand)}`}
              className="inline-flex items-center gap-2 rounded-chip border border-border bg-card px-3 py-2 text-sm font-medium transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <span>
                Next band: HSK {nextBand === 7 ? "7-9" : nextBand}
              </span>
              <span aria-hidden="true">&rarr;</span>
            </Link>
          ) : null}
        </nav>
      </div>
    </div>
  );
}
