import type { Metadata } from "next";
import Link from "next/link";

import type { HskBand } from "@/content/schema";
import { getUnit } from "@/lib/content/load";
import { buildSpeakingPlan } from "@/lib/speaking/plan";
import { displaySerif } from "@/lib/fonts/display";
import { SpeakingLoop } from "./SpeakingLoop";

export const metadata: Metadata = {
  title: "Speak back",
  description:
    "A four-exchange speaking loop: the app says a line, you answer without seeing it, and the next line depends on whether you were understood.",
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
  if (!Number.isSafeInteger(value) || value < 1) return 1;
  return Math.min(value, 1_000_000);
}

/**
 * The learner's own unit, when the page was reached from a place that knows it.
 *
 * `position` only orders the band's scenes by nearness — it never narrows the
 * pool — so a wrong or stale value costs a less-apt first scene rather than a
 * broken loop. A unit from another band is ignored outright: the band is the
 * page's own parameter, and mixing the two would pick a position that has no
 * meaning in this syllabus.
 */
function parseUnit(raw: string | undefined, band: HskBand) {
  if (!raw) return undefined;
  const unit = getUnit(raw);
  if (!unit || unit.band !== band) return undefined;
  return unit;
}

export default async function SpeakingLoopPage({
  searchParams,
}: {
  searchParams: Promise<{ band?: string; seed?: string; unit?: string }>;
}) {
  const { band: bandParam, seed: seedParam, unit: unitParam } = await searchParams;
  const band = parseBand(bandParam);
  const seed = parseSeed(seedParam);
  const unit = parseUnit(unitParam, band);
  const position = unit?.index;
  const plan = buildSpeakingPlan({ band, seed, ...(position === undefined ? {} : { position }) });
  const modelConfigured = Boolean(process.env.DEEPSEEK_API_KEY);

  return (
    <div className={`min-h-surface bg-background ${displaySerif.variable}`}>
      <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            <li>
              <Link href="/drills" className="underline-offset-4 hover:underline">
                Drills
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="font-medium text-foreground">
              Speak back
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-2xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Speaking · conversation
          </p>
          <h1 className="font-display text-display">Speak back</h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            Four exchanges drawn from this band&apos;s dialogues. The app says its line, you answer
            without the answer printed, and what the app says next depends on whether you were
            understood. It is a script with a branch, not an open conversation — and the page says
            which one you are getting.
          </p>
        </header>

        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          {position === undefined
            ? "The loop draws this band's dialogues. Nothing in it is invented — every line uses only words that its own unit or an earlier one taught, checked when the loop is built — and each card names its unit."
            : "The loop draws this band's dialogues, nearest your own unit first. When there are not enough scenes there — the first unit has sixteen words — it reaches further into the band, and each card names the unit it came from. Nothing in it is invented: every line uses only words that its own unit or an earlier one taught."}
        </p>

        {!modelConfigured && (
          <div className="mt-5 rounded-chip border border-warning/40 bg-warning/10 p-4">
            <p className="text-sm font-semibold text-warning">Running without a model</p>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              No model is connected. The loop still runs, but it is the authored script: it branches
              on what you actually said — continue, repeat, or move on — rather than holding open
              conversation. Every Mandarin line is one the course already taught, so the vocabulary
              constraint holds by construction.
            </p>
          </div>
        )}

        <div className="mt-5 rounded-chip border border-border bg-card p-4">
          <p className="text-sm font-medium">What is and is not being graded</p>
          <ul className="mt-2 space-y-1 text-sm leading-relaxed text-muted-foreground">
            <li>
              <span className="font-medium text-foreground">Graded:</span> whether the browser
              recogniser resolves your first answer into something the scene accepts. A recogniser
              is doing what a listener does, minus the patience.
            </li>
            <li>
              <span className="font-medium text-foreground">Not graded:</span> tone accuracy,
              grammar, fluency, or a different but valid answer the scene did not anticipate.
            </li>
            <li>
              <span className="font-medium text-foreground">Typed answers are rehearsal.</span> They
              are checked for content, kept in your own record so a teacher can see them, and
              labelled as typed — but they are never counted as speaking evidence and cannot count
              toward the milestone.
            </li>
            <li>
              <span className="font-medium text-foreground">The recogniser is not everywhere.</span>{" "}
              It exists in Chromium browsers and sends your audio to the browser vendor. No audio is
              sent to us or stored anywhere; only the text you typed or the transcript the
              recogniser returned joins your own record. Safari and Firefox fall back to typing.
            </li>
          </ul>
        </div>

        <section aria-labelledby="bands-heading" className="mt-6">
          <h2 id="bands-heading" className="sr-only">
            Choose a band
          </h2>
          <ul className="flex flex-wrap gap-2">
            {BANDS.map((entry) => {
              const active = entry === band;
              return (
                <li key={entry}>
                  <Link
                    href={`/speaking?band=${entry}&seed=${seed}${active && unit ? `&unit=${unit.id}` : ""}`}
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

        <section aria-labelledby="loop-heading" className="mt-6">
          <h2 id="loop-heading" className="sr-only">
            Speaking loop
          </h2>
          {/* A new scene set is a new loop: the key remounts it so the previous
              loop's index and scorecard cannot survive the client navigation. */}
          <SpeakingLoop
            position={position ?? null}
            unitId={unit?.id ?? null}
            key={`${band}-${seed}-${unit?.id ?? ""}`}
            plan={plan}
            band={band}
            seed={seed}
            bandLabel={BAND_LABELS[band] ?? "HSK 1"}
            modelConfigured={modelConfigured}
          />
        </section>

        <section className="mt-8 border-t border-border pt-6">
          <h2 className="text-sm font-semibold">Why this is not the eight-minute roleplay</h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            The milestone asks a stranger to understand you for eight unscripted minutes. A browser
            cannot stage that. What this loop does measure is the first half: twelve distinct
            prompts, unseen, answered on the first try without repetition. Three loops at{" "}
            <span className="font-medium text-foreground">eleven of twelve understood</span> is the
            pass threshold, and the evidence record says it is a proxy. A missed prompt is kept as a
            repair for the next visit.
          </p>
          <nav aria-label="Related" className="mt-3 flex flex-wrap gap-2">
            <Link
              href={`/drills/speaking?band=${band}`}
              className="rounded-chip border border-border px-3 py-1.5 text-sm hover:bg-muted"
            >
              Read a line aloud
            </Link>
            <Link
              href="/tutors"
              className="rounded-chip border border-border px-3 py-1.5 text-sm hover:bg-muted"
            >
              Scripted tutors
            </Link>
            <Link
              href="/progress"
              className="rounded-chip border border-border px-3 py-1.5 text-sm hover:bg-muted"
            >
              Progress
            </Link>
          </nav>
        </section>
      </div>
    </div>
  );
}
