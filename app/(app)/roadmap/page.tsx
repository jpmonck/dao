import type { Metadata } from "next";
import Link from "next/link";

import { MainNav } from "@/components/layout/main-nav";
import { HSK_BANDS, type HskBand } from "@/content/schema";
import { getUnits } from "@/lib/content/load";
import { HOURS_TO_PROFICIENCY } from "@/lib/planner/shapes";
import {
  DEFAULT_WORDS_PER_HOUR,
  buildRoadmap,
  volumeTable,
  type RoadmapBandInput,
  type RoadmapWeek,
} from "@/lib/roadmap/plan";
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: "Ninety days · Dao",
  description:
    "What three months of daily study actually buys, computed from the HSK spine at three volumes: the units you finish, the words you meet, and what that is not.",
};

const numberFormat = new Intl.NumberFormat("en-US");

/** English, because a beginner cannot read the unit's own can-do sentences yet. */
const BAND_CAN_DO: Record<number, string> = {
  1:
    "Introduce yourself, say yes and no, ask who someone is, use numbers and money, name family and everyday objects.",
  2:
    "Talk about your day, order food, shop, describe people and places, and say what you did yesterday.",
  3:
    "Handle school, work and travel, link two ideas, give a reason, and hold a short conversation with someone patient.",
  4:
    "Give opinions, make plans, compare things, and follow a conversation on a familiar topic at natural speed.",
  5:
    "Read news, discuss abstract ideas, and work in a professional setting with some repair.",
  6: "Follow nuance and idiom, and read extended argument without a dictionary on every line.",
  7: "Read academic and literary prose, and translate with judgement.",
};

const CHECKPOINT_HREF = "/exam";

function bandLabel(band: number): string {
  return band === 7 ? "HSK 7-9" : `HSK ${band}`;
}

function bandSlug(band: number): string {
  return band === 7 ? "7-9" : String(band);
}

function roadmapBands(): RoadmapBandInput[] {
  return HSK_BANDS.map((band) => ({
    band,
    units: getUnits(band).map((unit) => ({
      id: unit.id,
      index: unit.index,
      title: unit.title,
      words: unit.wordIds.length,
      canDo: unit.canDo,
    })),
  })).filter((entry) => entry.units.length > 0);
}

function unitRange(week: RoadmapWeek): string | null {
  if (!week.first || !week.last) return null;
  if (week.first.band === week.last.band) {
    return week.first.index === week.last.index
      ? `Unit ${week.first.index}`
      : `Units ${week.first.index}–${week.last.index}`;
  }
  return `Unit ${week.first.index} (${bandLabel(week.first.band)}) → Unit ${week.last.index} (${bandLabel(week.last.band)})`;
}

function hrefFor(week: RoadmapWeek): string | null {
  if (!week.first) return null;
  const unit = getUnits(week.first.band as HskBand).find(
    (entry) => entry.index === week.first!.index,
  );
  return unit ? `/hsk/unit/${unit.id}` : null;
}

export default function RoadmapPage() {
  const bands = roadmapBands();
  const days = 90;
  const rows = volumeTable({ bands, days, hours: [0.5, 1, 2] });
  const chosen = buildRoadmap({ bands, days, hoursPerDay: 1 });
  const totalWords = bands.reduce(
    (total, band) => total + band.units.reduce((sub, unit) => sub + unit.words, 0),
    0,
  );
  const bandMinutes = HSK_BANDS.reduce(
    (total, band) =>
      total + getUnits(band).reduce((sub, unit) => sub + unit.targetMinutes, 0),
    0,
  );

  return (
    <main className={`min-h-screen bg-background text-foreground ${displaySerif.variable}`}>
      <MainNav />
      <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
        <header className="max-w-2xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Ninety days
          </p>
          <h1 className="font-display text-display">
            What three months actually buys
          </h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            Not a promise, an arithmetic. The spine has {numberFormat.format(totalWords)}{" "}
            words in {numberFormat.format(bands.reduce((total, band) => total + band.units.length, 0))}{" "}
            units, so the question is only how many words a day you retain. This page
            runs that at three volumes and lays out the calendar each one produces.
          </p>
        </header>

        <section aria-labelledby="volume-heading" className="mt-8">
          <h2 id="volume-heading" className="text-lg font-semibold">
            Three volumes, three outcomes
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            The model assumes {DEFAULT_WORDS_PER_HOUR} new words retained per hour of
            guided study — lesson, drills and review included. That is an assumption, not
            a measurement: it is the number to argue with. Everything below moves if it
            moves.
          </p>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <caption className="sr-only">
                What ninety days buys at half an hour, one hour and two hours a day
              </caption>
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th scope="col" className="py-2 pr-3 font-semibold">Per day</th>
                  <th scope="col" className="py-2 pr-3 font-semibold">Words a day</th>
                  <th scope="col" className="py-2 pr-3 font-semibold">After 90 days</th>
                  <th scope="col" className="py-2 font-semibold">Units placed</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.hoursPerDay} className="border-b border-border/60 align-top">
                    <th scope="row" className="py-3 pr-3 text-left font-medium tabular-nums">
                      {row.hoursPerDay === 0.5 ? "30 min" : `${row.hoursPerDay} h`}
                    </th>
                    <td className="py-3 pr-3 tabular-nums text-muted-foreground">
                      {row.roadmap.wordsPerDay}
                    </td>
                    <td className="py-3 pr-3">
                      {row.headline}
                      {row.roadmap.reachedBand ? (
                        <Link
                          href={`/hsk/${bandSlug(row.roadmap.reachedBand)}`}
                          className="ml-2 text-xs font-medium text-primary underline underline-offset-4"
                        >
                          sit the paper
                        </Link>
                      ) : null}
                    </td>
                    <td className="py-3 tabular-nums text-muted-foreground">
                      {row.roadmap.unitsPlaced} / {numberFormat.format(row.roadmap.unitsTotal)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            {rows[0].roadmap.reachedBand
              ? `Half an hour a day finishes HSK ${rows[0].roadmap.reachedBand} and starts HSK ${
                  rows[0].roadmap.reachedBand + 1
                }. `
              : "Half an hour a day does not finish a band. "}
            {rows[1].roadmap.reachedBand
              ? `An hour a day finishes HSK ${rows[1].roadmap.reachedBand} and starts HSK ${
                  rows[1].roadmap.reachedBand + 1
                }. `
              : ""}
            {rows[2].roadmap.reachedBand
              ? `Two hours a day finishes HSK ${rows[2].roadmap.reachedBand} and starts HSK ${
                  rows[2].roadmap.reachedBand + 1
                }. `
              : ""}
            That is the honest spread: doubling the hours buys another band, and no
            schedule turns three months into fluency.
          </p>
        </section>

        <section aria-labelledby="calendar-heading" className="mt-10 border-t border-border pt-8">
          <h2 id="calendar-heading" className="text-lg font-semibold">
            The twelve weeks, at an hour a day
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            The pace follows words, not units: a fifteen-word unit is a bit under a day
            early on, and a forty-word HSK 4 unit is more than one. Whatever the day does
            not need for new material goes to retrieval and speaking rather than to a
            second lesson. Days are numbered, not dated: a plan that shifts every time
            you miss a Tuesday is not a plan.
          </p>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <caption className="sr-only">
                Twelve-week calendar at one hour a day
              </caption>
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th scope="col" className="py-2 pr-3 font-semibold">Week</th>
                  <th scope="col" className="py-2 pr-3 font-semibold">Days</th>
                  <th scope="col" className="py-2 pr-3 font-semibold">Units</th>
                  <th scope="col" className="py-2 pr-3 font-semibold">New words</th>
                  <th scope="col" className="py-2 font-semibold">Checkpoint</th>
                </tr>
              </thead>
              <tbody>
                {chosen.weeks.map((week) => {
                  const range = unitRange(week);
                  const href = hrefFor(week);
                  return (
                    <tr key={week.week} className="border-b border-border/60 align-top">
                      <th scope="row" className="py-3 pr-3 text-left font-medium tabular-nums">
                        {week.week}
                      </th>
                      <td className="py-3 pr-3 tabular-nums text-muted-foreground">
                        {week.dayStart}–{week.dayEnd}
                      </td>
                      <td className="py-3 pr-3">
                        {range ? (
                          href ? (
                            <Link href={href} className="underline-offset-4 hover:underline">
                              {range}
                            </Link>
                          ) : (
                            range
                          )
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                        {week.bands.length > 0 ? (
                          <span className="mt-0.5 block text-xs text-muted-foreground">
                            {week.bands.map(bandLabel).join(" → ")}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-3 pr-3 tabular-nums text-muted-foreground">
                        {week.newWords}
                      </td>
                      <td className="py-3">
                        {week.checkpoint ? (
                          <span className="inline-flex flex-col gap-1">
                            <Link
                              href={week.checkpoint.href}
                              className="font-medium text-primary underline underline-offset-4"
                            >
                              {week.checkpoint.label}
                            </Link>
                            <span className="text-xs leading-relaxed text-muted-foreground">
                              {week.checkpoint.note}
                            </span>
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            {chosen.partial
              ? `The window ends ${chosen.partial.unitsDone} units into HSK ${chosen.partial.band}, so the last week is mid-band. That is the shape of every fixed-length plan: something is always cut in the middle, and it is better to know which.`
              : "The window closes exactly on a band boundary, which is a coincidence of the arithmetic and not a target."}
          </p>
        </section>

        <section aria-labelledby="bands-heading" className="mt-10 border-t border-border pt-8">
          <h2 id="bands-heading" className="text-lg font-semibold">
            What each band gives you
          </h2>
          <ul className="mt-4 space-y-3">
            {chosen.spans.map((span) => (
              <li key={span.band} className="rounded-chip border border-border bg-card p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-base font-semibold">
                    <Link
                      href={`/hsk/${bandSlug(span.band)}`}
                      className="underline-offset-4 hover:underline"
                    >
                      {bandLabel(span.band)}
                    </Link>
                  </h3>
                  <p className="text-xs tabular-nums text-muted-foreground">
                    days {span.startDay}–{span.endDay} ·{" "}
                    {span.complete
                      ? `${span.units.length} units`
                      : `${span.units.length} of ${span.unitsTotal} units`}{" "}
                    · {numberFormat.format(span.words)} words
                    {span.complete
                      ? ""
                      : ` · the band needs ${span.allottedDays} days, so it runs past day ${days}`}
                  </p>
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  {BAND_CAN_DO[span.band] ?? "No summary recorded for this band."}
                </p>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="not-heading" className="mt-10 border-t border-border pt-8">
          <h2 id="not-heading" className="text-lg font-semibold">
            What this is not
          </h2>
          <div className="mt-3 max-w-2xl space-y-3 text-sm leading-relaxed text-muted-foreground">
            <p>
              Finishing HSK 3 is not fluency. It is roughly B1: you can survive daily
              life, hold a conversation with someone who is patient, and read simple
              text. Fluency, in the sense of following ordinary speech between two
              native speakers, is a different quantity — the working figure used
              elsewhere in this app is {numberFormat.format(HOURS_TO_PROFICIENCY)}{" "}
              hours of guided study, and ninety days at an hour is 90.
            </p>
            <p>
              Three things on this calendar are load-bearing and easy to skip: the
              first-tones lesson (a bad tone is paid for on every word that contains
              it), the review queue (words leave memory on a schedule, not a wish), and
              speaking out loud (recognition does not become production by itself).
            </p>
            <p>
              The band checkpoints are practice papers, not certificates. A timed paper
              at the end of a band is the only honest test of whether the band is
              finished; a unit you clicked through is not.
            </p>
          </div>
        </section>

        <section aria-labelledby="start-heading" className="mt-10 border-t border-border pt-8">
          <h2 id="start-heading" className="text-lg font-semibold">
            Day one
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Today is the four tones, then unit 1. Everything on this page is a
            consequence of doing that once.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href="/drills/tone/first"
              className="inline-flex items-center justify-center rounded-chip bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              The four tones →
            </Link>
            <Link
              href="/today"
              className="inline-flex items-center justify-center rounded-chip border border-border bg-background px-3 py-2 text-sm font-medium transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Start today's session
            </Link>
            <Link
              href={CHECKPOINT_HREF}
              className="inline-flex items-center justify-center rounded-chip border border-border bg-background px-3 py-2 text-sm font-medium transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Sit a practice paper
            </Link>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            {numberFormat.format(bandMinutes)} minutes of lesson audio across all seven
            bands, before any review or practice time is counted.
          </p>
        </section>
      </div>
    </main>
  );
}
