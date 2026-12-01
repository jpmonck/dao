import Link from "next/link";

import { GrammarDrill } from "@/components/drills/GrammarDrill";
import type { HskBand } from "@/content/schema";
import { getUnit, getUnits } from "@/lib/content/load";
import { exampleCoverage, generateExercises } from "@/lib/drills/grammar";
import { getUnitPractice } from "@/lib/drills/practice";
import { MainNav } from "@/components/layout/main-nav";
import { displaySerif } from "@/lib/fonts/display";

export const metadata = {
  title: "Grammar drills · Dao",
  description:
    "Cloze, word order and translation drills generated from the official HSK grammar example sentences.",
};

const BANDS: Array<{ band: HskBand; label: string }> = [
  { band: 1, label: "HSK 1" },
  { band: 2, label: "HSK 2" },
  { band: 3, label: "HSK 3" },
  { band: 4, label: "HSK 4" },
  { band: 5, label: "HSK 5" },
  { band: 6, label: "HSK 6" },
  { band: 7, label: "HSK 7-9" },
];

interface PageSearchParams {
  band?: string;
  unit?: string;
  count?: string;
  seed?: string;
}

function parseBand(value: string | undefined): HskBand {
  const raw = value === "7-9" ? "7" : value;
  const number = Number(raw);
  if (Number.isInteger(number) && number >= 1 && number <= 7) return number as HskBand;
  return 1;
}

function parseCount(value: string | undefined): number {
  const number = Number(value ?? "10");
  if (!Number.isInteger(number)) return 10;
  return Math.min(50, Math.max(1, number));
}

function parseSeed(value: string | undefined): number {
  const number = Number(value ?? "1");
  return Number.isSafeInteger(number) ? number : 1;
}

export default async function GrammarDrillPage({
  searchParams,
}: {
  searchParams: Promise<PageSearchParams>;
}) {
  const params = await searchParams;
  const band = parseBand(params.band);
  const count = parseCount(params.count);
  const seed = parseSeed(params.seed);

  const coverage = exampleCoverage(band);
  const exercises = generateExercises({ band, count, seed });
  const label = BANDS.find((entry) => entry.band === band)?.label ?? `HSK ${band}`;

  // A unit-scoped set answers a different question from the band-wide drill:
  // not "what grammar does HSK 1 cover" but "what can someone who has finished
  // this unit read". The unit page links here with `?band=`, so the picker
  // below is how a learner reaches their exact unit without a dead end.
  const requestedUnit = params.unit ? getUnit(params.unit) : null;
  const unitPractice = requestedUnit ? getUnitPractice(requestedUnit.id) : null;

  if (requestedUnit && unitPractice && unitPractice.exercises.length > 0) {
    const unitLabel = BANDS.find((entry) => entry.band === requestedUnit.band)?.label ??
      `HSK ${requestedUnit.band}`;
    return (
      <main className={`min-h-screen bg-background text-foreground ${displaySerif.variable}`}>
        <MainNav />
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
              <li>
                <Link
                  href={`/hsk/unit/${requestedUnit.id}`}
                  className="rounded-chip underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  Unit {requestedUnit.index}
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li aria-current="page" className="font-medium text-foreground">
                Sentence building
              </li>
            </ol>
          </nav>

          <header className="mt-6 max-w-2xl space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-primary">
              {unitLabel} · unit {requestedUnit.index}
            </p>
            <h1 className="font-display text-display">
              Sentence building
            </h1>
            <p className="text-base leading-relaxed text-muted-foreground">
              {`Every Chinese word here is from Unit ${requestedUnit.index} or earlier — ${
                unitPractice.metWords
              } words met so far. Items come from this unit’s own dialogue and grammar examples${
                unitPractice.reviewItems > 0
                  ? `, plus ${unitPractice.reviewItems} review line${
                      unitPractice.reviewItems === 1 ? "" : "s"
                    } from an earlier unit, each labelled with where it comes from`
                  : ""
              }. Nothing is invented to fill a quota.`}
            </p>
          </header>

          <section aria-labelledby="unit-drill-heading" className="mt-8">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="unit-drill-heading" className="text-h3 font-semibold">
                Practise Unit {requestedUnit.index}
              </h2>
              <p className="text-sm text-muted-foreground">
                {unitPractice.exercises.length} item
                {unitPractice.exercises.length === 1 ? "" : "s"}
              </p>
            </div>
            <div className="mt-4">
              <GrammarDrill exercises={unitPractice.exercises} />
            </div>
          </section>

          <nav className="mt-8 flex flex-wrap gap-4 border-t border-border pt-4 text-sm">
            <Link
              href={`/drills/grammar?band=${requestedUnit.band}`}
              className="underline underline-offset-4 hover:text-foreground"
            >
              Band-wide {unitLabel} drills
            </Link>
            <Link
              href={`/hsk/unit/${requestedUnit.id}`}
              className="underline underline-offset-4 hover:text-foreground"
            >
              Back to Unit {requestedUnit.index}
            </Link>
          </nav>
        </div>
      </main>
    );
  }

  const available = [
    coverage.capable.cloze > 0 ? "cloze" : null,
    coverage.capable.order > 0 ? "word order" : null,
    coverage.capable.translate > 0 ? "translation" : null,
  ].filter((kind): kind is string => kind !== null);

  const unavailable: string[] = [];
  if (coverage.capable.cloze === 0) {
    unavailable.push(
      "Cloze is unavailable: no usable example has a locatable span plus three same-length distractor spans from other examples at this band.",
    );
  }
  if (coverage.capable.order === 0) {
    unavailable.push(
      "Word order is unavailable: an ordering item needs a short example that splits into 3 to 12 clause fragments, and none of the usable examples here does.",
    );
  }
  if (coverage.capable.translate === 0) {
    unavailable.push("Translation is unavailable: no example in this band has an English gloss.");
  }

  return (
    <main className={`min-h-screen bg-background text-foreground ${displaySerif.variable}`}>
      <MainNav />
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
              Grammar drills
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-2xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Official examples only
          </p>
          <h1 className="font-display text-display">Grammar drills</h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            Cloze, word order and translation built only from the official HSK grammar example
            sentences. Every answer is an official sentence or a span of one; every wrong option is
            a span of another example at the same band. Nothing is invented, and a short band
            returns a short set.
          </p>
        </header>

        <nav aria-label="Choose a band" className="mt-6 flex flex-wrap gap-2">
          {BANDS.map((entry) => {
            const active = entry.band === band;
            return (
              <Link
                key={entry.band}
                href={`/drills/grammar?band=${entry.band}&count=${count}&seed=${seed}`}
                aria-current={active ? "page" : undefined}
                className={
                  active
                    ? "rounded-chip bg-primary px-3 py-2 text-sm font-medium text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                    : "rounded-chip border border-border bg-card px-3 py-2 text-sm font-medium transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                }
              >
                {entry.label}
              </Link>
            );
          })}
        </nav>

        <section aria-labelledby="unit-picker-heading" className="mt-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="unit-picker-heading" className="text-base font-semibold">
              Practise one unit
            </h2>
            <p className="text-sm text-muted-foreground">Words met by the end of that unit</p>
          </div>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            The band-wide set below quotes official examples, which sometimes use words from
            later units. A unit set uses only words taught up to and including that unit, and
            says so when a line is borrowed from an earlier unit as review.
          </p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {getUnits(band).map((unit) => {
              const practice = getUnitPractice(unit.id);
              return (
                <li key={unit.id}>
                  <Link
                    href={`/drills/grammar?unit=${unit.id}`}
                    className="flex items-baseline justify-between gap-3 rounded-chip border border-border bg-card px-3 py-2 text-sm transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  >
                    <span className="min-w-0">
                      <span className="font-medium tabular-nums">Unit {unit.index}</span>
                      <span className="ml-2 text-muted-foreground">{unit.subtitle}</span>
                    </span>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                      {practice ? `${practice.exercises.length} item${practice.exercises.length === 1 ? "" : "s"}` : "none"}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        <section
          aria-labelledby="coverage-heading"
          className="mt-6 rounded-panel border border-border bg-card p-4"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="coverage-heading" className="text-base font-semibold">
              {label} coverage
            </h2>
            <p className="text-sm text-muted-foreground">
              {coverage.usableExamples} usable of {coverage.examples} official examples
            </p>
          </div>

          <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <dt className="text-xs text-muted-foreground">Grammar points</dt>
              <dd className="mt-0.5 text-lg font-semibold tabular-nums">{coverage.grammarPoints}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">With usable examples</dt>
              <dd className="mt-0.5 text-lg font-semibold tabular-nums">
                {coverage.pointsWithUsableExamples}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Usable examples</dt>
              <dd className="mt-0.5 text-lg font-semibold tabular-nums">
                {coverage.usableExamples}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Maximum items</dt>
              <dd className="mt-0.5 text-lg font-semibold tabular-nums">
                {coverage.maxExercises}
              </dd>
            </div>
          </dl>

          <p className="mt-3 text-sm text-muted-foreground">
            {available.length > 0
              ? `This band can build: ${available.join(", ")}.`
              : "This band cannot build any exercise kind yet."}
          </p>
          {unavailable.length > 0 ? (
            <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
              {unavailable.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          ) : null}
        </section>

        <section aria-labelledby="drill-heading" className="mt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="drill-heading" className="text-h3 font-semibold">
              Practise
            </h2>
            <p className="text-sm text-muted-foreground">
              {exercises.length} item{exercises.length === 1 ? "" : "s"} · seed {seed}
            </p>
          </div>

          <div className="mt-4">
            {exercises.length > 0 ? (
              <GrammarDrill exercises={exercises} />
            ) : (
              <p className="rounded-panel border border-dashed border-border p-6 text-sm text-muted-foreground">
                No drill can be built for {label} with the current corpus. Try another band.
              </p>
            )}
          </div>
        </section>

        <p className="mt-8 border-t border-border pt-4 text-xs text-muted-foreground">
          Machine-readable:{" "}
          <Link
            href={`/api/drills/grammar?band=${band}&count=${count}&seed=${seed}`}
            className="underline underline-offset-4 hover:text-foreground"
          >
            /api/drills/grammar?band={band}&amp;count={count}&amp;seed={seed}
          </Link>
          . Asking for more items than the band supports returns a shorter set, never padded
          content.
        </p>
      </div>
    </main>
  );
}
