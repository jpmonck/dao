import type { Metadata } from "next";
import Link from "next/link";

import { SandhiDrill } from "@/components/drills/SandhiDrill";
import { sandhiItems, sandhiMissing, sandhiComplete } from "@/lib/drills/sandhi";
import { SANDHI_ITEMS, SANDHI_POINT } from "@/lib/drills/sandhi-grade";
import { MainNav } from "@/components/layout/main-nav";
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: "Connected-speech tones · Dao",
  description:
    "Hear an eight-syllable phrase at natural speed and transcribe its tones. Twelve phrases, four candidate sequences each, one syllable apart.",
};

export default async function SandhiPage() {
  const items = sandhiItems();
  const missing = sandhiMissing();
  const complete = sandhiComplete();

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
              Connected-speech tones
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-2xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Milestone sound.connected-speech · point {SANDHI_POINT}
          </p>
          <h1 className="font-display text-display">Connected-speech tones</h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            Twelve eight-syllable phrases at natural speed. Hear one, then pick the tone sequence you
            heard from four candidates. Each wrong candidate differs from the truth in exactly one
            syllable, so the only way through is to hear all eight — and a miss tells you how far off
            you were.
          </p>
        </header>

        <section
          aria-labelledby="limit-heading"
          className="mt-6 rounded-panel border border-warning/40 bg-warning/10 p-4 text-warning"
        >
          <h2 id="limit-heading" className="text-base font-semibold">
            What this does not measure, and why it can only rule out
          </h2>
          <p className="mt-1 text-sm leading-relaxed">
            The milestone names three things: third-tone sandhi, the 一 and 不 shifts, and
            neutral-tone reduction. This set contains the third — several phrases carry 的, 了, 们,
            呢 or a neutral second syllable — and none of the first two. Every phrase avoids 一, 不
            and third-tone + third-tone adjacency on purpose: the phrases are synthesised, and there
            is no way from here to verify what the synthesizer does with those rules. A question
            whose right answer nobody has checked is worse than no question.
          </p>
          <p className="mt-2 text-sm leading-relaxed">
            So a high score here is real evidence of tone tracking at speed, but it is not the whole
            milestone, and nothing above the bar is recorded. Below half, transcribing an
            eight-syllable phrase is not happening, and that failure stands whatever the sandhi
            detail is.
          </p>
        </section>

        <section
          aria-labelledby="set-heading"
          className="mt-6 rounded-panel border border-border bg-card p-4"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="set-heading" className="text-base font-semibold">
              The set
            </h2>
            <p className="text-sm text-muted-foreground">
              {items.length} of {SANDHI_ITEMS} phrases with audio
            </p>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Recorded with the same Mandarin voice the tone drills use, at rate 1.0 — the synthesizer
            joins the syllables without gaps, which is the closest this pipeline gets to connected
            speech. The phrases are unseen: none of them appears in a lesson, a graded passage or a
            dictation item.
          </p>
          {missing.length > 0 ? (
            <p className="mt-2 rounded-chip border border-destructive/40 bg-destructive/5 p-3 text-xs">
              Dropped for missing audio or the wrong syllable count: {missing.join(", ")}. Run{" "}
              <code>pnpm audio:sandhi</code>.
            </p>
          ) : null}
        </section>

        <section aria-labelledby="drill-heading" className="mt-8">
          <h2 id="drill-heading" className="sr-only">
            Practise
          </h2>
          <SandhiDrill items={items} />
        </section>

        <section aria-labelledby="evidence-heading" className="mt-8 border-t border-border pt-4">
          <h2 id="evidence-heading" className="text-sm font-semibold">
            What gets recorded
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            One row per phrase with{" "}
            <code className="break-words">
              kind: &quot;listening&quot;, point: &quot;{SANDHI_POINT}&quot;, exerciseId: &quot;cs-01&quot;
            </code>{" "}
            and whether the sequence was exact. The evidence rule counts distinct phrases and records
            a failure below 50%; it never records a pass. Nothing is sent to a server.
            {complete ? "" : " The set is incomplete, so the rule will not judge at all."}
          </p>
        </section>
      </div>
    </main>
  );
}
