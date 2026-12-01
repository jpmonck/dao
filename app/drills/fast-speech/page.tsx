import type { Metadata } from "next";
import Link from "next/link";

import { SyllableCountDrill } from "@/components/drills/SyllableCountDrill";
import { fastItems, fastItem, fastMissing } from "@/lib/listening/fast";
import { FAST_POINT, FAST_SEGMENTS } from "@/lib/listening/fast-shared";
import { MainNav } from "@/components/layout/main-nav";
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: "Fast speech · Dao",
  description:
    "Half a minute of natural-speed speech in six segments, and a syllable count for each. Milestone sound.fast-speech.",
};

export default async function FastSpeechPage({
  searchParams,
}: {
  searchParams: Promise<{ clip?: string }>;
}) {
  const params = await searchParams;
  const items = fastItems();
  const chosen = (params.clip ? fastItem(params.clip) : null) ?? items[0] ?? null;
  const missing = fastMissing();

  return (
    <main className={`min-h-screen bg-background text-foreground ${displaySerif.variable}`}>
      <MainNav />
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
              Fast speech
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-2xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Milestone sound.fast-speech · point {FAST_POINT}
          </p>
          <h1 className="font-display text-display">Count the syllables</h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            Half a minute of speech at natural speed, cut into {FAST_SEGMENTS} segments. Play each one
            as often as you like and type how many syllables you heard. No transcript, before or
            during.
          </p>
        </header>

        <section aria-labelledby="bar-heading" className="mt-6 rounded-panel border border-border bg-card p-4">
          <h2 id="bar-heading" className="text-base font-semibold">
            Why counting syllables, and what it leaves out
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            <span className="font-medium text-foreground">sound.fast-speech</span> asks you to shadow-panel a
            thirty-second clip and match its syllable count within 10%. Nothing records your voice, so
            the shadowing half cannot be checked — the counting half can, and it is the half that
            fails first. If you cannot hear where the syllables are, shadowing is repetition of noise.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            The count is summed across the six segments: twelve syllables out of about a hundred and
            twenty is 10% and counts as met, thirty-six is 30% and counts as failed, and everything
            between is left unjudged. Counting is not comprehension — a listener can count correctly
            and understand nothing — so the record says what it measured.
          </p>
        </section>

        {missing.length > 0 ? (
          <p className="mt-4 rounded-chip border border-destructive/40 bg-destructive/5 p-3 text-xs">
            Dropped for missing segments or a short clip: {missing.join(", ")}. Run{" "}
            <code>pnpm audio:fast</code>.
          </p>
        ) : null}

        <section aria-labelledby="drill-heading" className="mt-8">
          <h2 id="drill-heading" className="sr-only">
            Listen and count
          </h2>
          {chosen ? (
            <SyllableCountDrill item={chosen} />
          ) : (
            <p className="rounded-panel border border-dashed border-border p-6 text-sm text-muted-foreground">
              No clip has audio yet.
            </p>
          )}
        </section>

        <section aria-labelledby="evidence-heading" className="mt-8 border-t border-border pt-4">
          <h2 id="evidence-heading" className="text-sm font-semibold">
            What gets recorded
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            One row per segment with{" "}
            <code className="break-words">
              kind: &quot;listening&quot;, point: &quot;{FAST_POINT}&quot;, exerciseId: &quot;fs-01-3&quot;
            </code>
            , marked right when that segment was within 10%. The item passes only when the summed
            error over all six is within 10%. Nothing is sent to a server.
          </p>
        </section>
      </div>
    </main>
  );
}
