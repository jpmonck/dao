import type { Metadata } from "next";
import Link from "next/link";

import { ToneVoiceDrill } from "@/components/drills/ToneVoiceDrill";
import {
  generateToneVoiceTrials,
  TONE_VOICE_POINT,
  toneVoiceCoverage,
} from "@/lib/drills/tone-voices";
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: "The four tones",
};

const TRIAL_COUNT = 24;

function parseSeed(raw: string | undefined): number {
  if (!raw) return 1;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > 1_000_000) return 1;
  return value;
}

export default async function ToneVoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ seed?: string }>;
}) {
  const { seed: seedParam } = await searchParams;
  const seed = parseSeed(seedParam);

  const trials = generateToneVoiceTrials({ count: TRIAL_COUNT, seed });
  const coverage = toneVoiceCoverage();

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
              Tone talkers
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-2xl space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Unfamiliar voices
          </p>
          <h1 className="font-display text-display">
            Tone talkers
          </h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            Hear one recorded syllable, then pick which of the four tones it was.
            Every trial is a fixed clip from one of six talkers you have not met in
            the course, and all four tones are always on offer, so guessing scores
            25%. This is a screening test, not a certificate.
          </p>
        </header>

        <p className="mt-3 text-xs text-muted-foreground">
          {coverage.ready
            ? `${coverage.clips} clips from ${coverage.talkers} talkers are available; a set draws ${TRIAL_COUNT} trials, four per voice.`
            : `The recorded clips are not in this checkout (${coverage.syllables} syllables, ${coverage.talkers} talkers, ${coverage.clips} clips). The drill stays closed rather than substituting browser speech.`}
        </p>

        <section aria-labelledby="tone-voice-drill-heading" className="mt-8">
          <h2 id="tone-voice-drill-heading" className="sr-only">
            Tone identification drill
          </h2>
          <ToneVoiceDrill
            trials={trials}
            coverage={coverage}
            point={TONE_VOICE_POINT}
            initialSeed={seed}
            band={3}
          />
        </section>
      </div>
    </div>
  );
}
