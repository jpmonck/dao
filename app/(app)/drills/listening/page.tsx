import type { Metadata } from "next";
import Link from "next/link";

import { ListeningDrill } from "@/components/drills/ListeningDrill";
import type { HskBand } from "@/content/schema";
import {
  generateListening,
  listeningCoverage,
  type ListeningKind,
} from "@/lib/drills/listening";
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: "Listening",
};

const BANDS = [1, 2, 3, 4, 5, 6, 7] as const;
const ITEM_COUNT = 8;

const BAND_LABELS: Record<number, string> = {
  1: "HSK 1",
  2: "HSK 2",
  3: "HSK 3",
  4: "HSK 4",
  5: "HSK 5",
  6: "HSK 6",
  7: "HSK 7-9",
};

function parseBand(raw: string | undefined): HskBand {
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > 7) return 1;
  return value as HskBand;
}

function parseKind(raw: string | undefined): ListeningKind {
  return raw === "meaning" ? "meaning" : "audio";
}

export default async function ListeningDrillPage({
  searchParams,
}: {
  searchParams: Promise<{ band?: string; kind?: string }>;
}) {
  const { band: bandParam, kind: kindParam } = await searchParams;
  const band = parseBand(bandParam);
  const kind = parseKind(kindParam);

  const seed = band * 6151 + (kind === "meaning" ? 4099 : 0) + 1;
  const items = generateListening({ band, count: ITEM_COUNT, seed, kind });
  const coverage = listeningCoverage(band);

  return (
    <div className={`min-h-surface bg-background text-foreground ${displaySerif.variable}`}>
      <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            <li>
              <Link
                href="/drills"
                className="rounded-chip underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Drills
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="font-medium text-foreground">
              Listening
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-2xl space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Comprehensible input
          </p>
          <h1 className="font-display text-display">Listening</h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            Every line comes from a dialogue you will meet in the course, written
            with vocabulary you have already been taught. Hear it once, then say
            what it meant. Replay as often as you like: recognition under real
            speech is the skill that transfers.
          </p>
        </header>

        <nav aria-label="Choose a band" className="mt-6">
          <ul className="flex flex-wrap gap-2">
            {BANDS.map((entry) => {
              const active = entry === band;
              return (
                <li key={entry}>
                  <Link
                    href={`/drills/listening?band=${entry}&kind=${kind}`}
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
        </nav>

        <nav aria-label="Choose a direction" className="mt-3">
          <ul className="flex flex-wrap gap-2">
            {(
              [
                { value: "audio" as const, label: "Hear it → meaning" },
                { value: "meaning" as const, label: "Meaning → Chinese" },
              ]
            ).map((entry) => {
              const active = entry.value === kind;
              return (
                <li key={entry.value}>
                  <Link
                    href={`/drills/listening?band=${band}&kind=${entry.value}`}
                    aria-current={active ? "page" : undefined}
                    className={
                      active
                        ? "inline-flex rounded-chip border border-primary bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
                        : "inline-flex rounded-chip border border-border bg-card px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
                    }
                  >
                    {entry.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <p className="mt-3 text-xs text-muted-foreground">
          {coverage.lines} dialogue lines in {BAND_LABELS[band]} can be used here;
          a set draws {Math.min(ITEM_COUNT, coverage.maxItems)} of them.
        </p>

        <section aria-labelledby="listening-drill-heading" className="mt-8">
          <h2 id="listening-drill-heading" className="sr-only">
            Listening drill
          </h2>
          <ListeningDrill
            items={items}
            band={band}
            kind={kind}
            count={ITEM_COUNT}
            initialSeed={seed}
          />
        </section>
      </div>
    </div>
  );
}
