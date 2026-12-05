import type { Metadata } from "next";
import Link from "next/link";

import { TonePairDrill } from "@/components/drills/TonePairDrill";
import {
  buildMinimalPairIndex,
  getMinimalPairStats,
  pickTrials,
  toneName,
} from "@/lib/drills/minimal-pairs";
import { loadToneVoiceManifest } from "@/lib/audio/tone-voices";
import {
  indexRecorded,
  rebuildTrial,
  recordedCount,
} from "@/lib/drills/tone-pair-audio";
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: "Tone pairs",
};

const TRIAL_COUNT = 10;
const BANDS = [1, 2, 3, 4, 5, 6, 7] as const;

const BAND_LABELS: Record<number, string> = {
  1: "HSK 1",
  2: "HSK 2",
  3: "HSK 3",
  4: "HSK 4",
  5: "HSK 5",
  6: "HSK 6",
  7: "HSK 7-9",
};

function parseBand(raw: string | undefined): number {
  if (!raw) return 1;
  const value = Number(raw);
  return Number.isInteger(value) && value >= 1 && value <= 7 ? value : 1;
}

function parseSyllables(raw: string | undefined): 1 | 2 {
  return raw === "2" ? 2 : 1;
}

function parseFocus(raw: string | undefined): number[] {
  if (!raw) return [];
  return Array.from(
    new Set(
      raw
        .split(",")
        .map((part) => part.trim())
        .filter((part) => /^[1-4]$/.test(part))
        .map(Number),
    ),
  );
}

export default async function ToneDrillPage({
  searchParams,
}: {
  searchParams: Promise<{ band?: string; syllables?: string; focus?: string }>;
}) {
  const { band: bandParam, syllables: syllablesParam, focus: focusParam } = await searchParams;
  const band = parseBand(bandParam);
  const syllables = parseSyllables(syllablesParam);
  const focus = parseFocus(focusParam);

  const index = buildMinimalPairIndex();
  const seed = band * 7919 + 1 + (syllables === 2 ? 104_729 : 0);
  const picked = pickTrials({
    index,
    count: TRIAL_COUNT,
    bands: [band],
    seed,
    syllables,
    focus,
  });
  // Prefer the recording wherever one exists for what is actually spoken: for a
  // single syllable, the quartet it came from; for a two-syllable word, the
  // whole-word clip. Either way the audio and the marked answer come from the
  // same authored source. Trials with nothing recorded keep the synthesised
  // path and say so.
  const manifest = loadToneVoiceManifest();
  const recorded = indexRecorded(manifest);
  const trials = picked.map((trial, position) =>
    rebuildTrial(trial, recorded, manifest, position),
  );
  const recordedPrompts = recordedCount(trials);
  const stats = getMinimalPairStats(index);
  // When this band has nothing to draw, find the ones that do. Asking the same
  // picker the drill uses is the only way to be sure a suggested band is real.
  const elsewhere =
    trials.length === 0
      ? BANDS.filter(
          (candidate) =>
            pickTrials({ index, count: 1, bands: [candidate], seed, syllables, focus })
              .length > 0,
        )
      : [];
  const bandStats = stats.byBand[String(band)];
  const sizeStats = stats.bySyllables[String(syllables)];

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
                Lessons
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="font-medium text-foreground">
              Tone pairs
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-2xl space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Ear training
          </p>
          <h1 className="font-display text-display">
            Tone minimal pairs
          </h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            {syllables === 1
              ? "Hear one syllable, then choose the character you heard. Every option uses the same sounds and differs only in tone, so the answer is in the pitch contour, not the spelling."
              : "Hear a two-syllable word, then choose the word whose tone pattern you heard. Sandhi is applied: 3–3 is spoken and labelled 2–3, so the label matches the audio."}
          </p>
          <p className="text-sm leading-relaxed text-muted-foreground">
            This is a check, not a lesson: if you have never heard the four tones,
            start with{" "}
            <Link
              href="/drills/tone/first"
              className="font-medium text-primary underline underline-offset-4"
            >
              the six-minute first-tones lesson
            </Link>
            . Otherwise a score under half here means the guesses are doing the work,
            not the ear.
          </p>
        </header>

        <nav aria-label="Choose a band" className="mt-6">
          <ul className="flex flex-wrap gap-2">
            {BANDS.map((entry) => {
              const active = entry === band;
              return (
                <li key={entry}>
                  <Link
                    href={`/drills/tone?band=${entry}&syllables=${syllables}${
                      focus.length > 0 ? `&focus=${focus.join(",")}` : ""
                    }`}
                    aria-current={active ? "page" : undefined}
                    className={
                      active
                        ? "inline-flex rounded-chip border border-primary bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                        : "inline-flex rounded-chip border border-border bg-card px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                    }
                  >
                    {BAND_LABELS[entry]}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <nav aria-label="Contrast size" className="mt-3">
          <ul className="flex flex-wrap gap-2 text-sm">
            {([1, 2] as const).map((size) => (
              <li key={size}>
                <Link
                  href={`/drills/tone?band=${band}&syllables=${size}${
                    focus.length > 0 ? `&focus=${focus.join(",")}` : ""
                  }`}
                  aria-current={size === syllables ? "page" : undefined}
                  className={
                    size === syllables
                      ? "inline-flex rounded-chip border border-primary bg-primary px-3 py-1.5 font-medium text-primary-foreground"
                      : "inline-flex rounded-chip border border-border bg-card px-3 py-1.5 font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
                  }
                >
                  {size === 1 ? "One syllable" : "Two syllables"}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        {focus.length > 0 ? (
          <p className="mt-3 rounded-chip border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-warning">
            Focus set by your plan: {focus.map((tone) => toneName(tone)).join(" and ")}.
            New sets will bias toward those tones.
          </p>
        ) : null}

        <p className="mt-3 text-xs text-muted-foreground">
          {sizeStats?.buckets ?? 0} playable{" "}
          {syllables === 1 ? "single-tone" : "two-syllable"} buckets in the whole
          corpus, {bandStats?.buckets ?? 0} playable in {BAND_LABELS[band]}, and{" "}
          {bandStats?.items ?? 0} source items in this band.
          {bandStats && bandStats.buckets < 10
            ? " This band is thin; fewer than ten contrasts can be drawn from it."
            : null}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          {trials.length === 0
            ? // Nothing was drawn, so there is nothing to say about how it is
              // played. "None of the prompts ... use your system's voice" reads
              // as a broken set rather than an empty band.
              "No prompts were drawn at this size and band, so nothing is playing yet."
            : recordedPrompts > 0
              ? `${recordedPrompts} of ${trials.length} prompts in this set are studio recordings in six voices${
                  recordedPrompts < trials.length ? "; the rest use your system's Mandarin voice" : ""
                }.`
              : "None of the prompts in this set have a studio recording, so they use your system's Mandarin voice, and the drill says so if you have none installed."}
        </p>

        <section aria-labelledby="drill-heading" className="mt-8">
          <h2 id="drill-heading" className="sr-only">
            Tone pair drill
          </h2>
          {trials.length === 0 ? (
            <div className="rounded-card border border-border bg-muted/40 p-5">
              <p className="text-sm text-foreground">
                {BAND_LABELS[band]} has no {syllables === 1 ? "single-tone" : "two-syllable"}{" "}
                contrasts yet: a minimal pair needs two words that differ only in tone, and
                this band does not have two at the same level.
              </p>
              {elsewhere.length > 0 ? (
                <>
                  <p className="mt-2 text-sm text-muted-foreground">
                    These bands do have {syllables === 1 ? "single-tone" : "two-syllable"} pairs:
                  </p>
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {elsewhere.map((candidate) => (
                      <li key={candidate}>
                        <Link
                          href={`/drills/tone?band=${candidate}&syllables=${syllables}`}
                          className="rounded-chip border border-border bg-background px-3 py-1.5 text-sm text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                        >
                          {BAND_LABELS[candidate]}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
              <p className="mt-3 text-sm text-muted-foreground">
                {syllables === 2 ? (
                  <Link
                    href={`/drills/tone?band=${band}&syllables=1`}
                    className="underline underline-offset-4 hover:text-foreground"
                  >
                    Practise single tones at this band instead.
                  </Link>
                ) : (
                  <Link
                    href="/drills/tone"
                    className="underline underline-offset-4 hover:text-foreground"
                  >
                    Back to the tone drill.
                  </Link>
                )}
              </p>
            </div>
          ) : (
            <TonePairDrill
              trials={trials}
              band={band}
              count={TRIAL_COUNT}
              initialSeed={seed}
              syllables={syllables}
              focus={focus}
            />
          )}
        </section>
      </div>
    </div>
  );
}
