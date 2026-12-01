import type { Metadata } from "next";
import Link from "next/link";

import { PodcastDrill } from "@/components/drills/PodcastDrill";
import { podcastItems, podcastItem, podcastMissing } from "@/lib/listening/podcast";
import { PODCAST_POINT, PODCAST_QUESTIONS } from "@/lib/listening/podcast-shared";
import { MainNav } from "@/components/layout/main-nav";
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: "Conversation · Dao",
  description:
    "A three-minute two-person conversation at natural speed, then ten questions. Milestone listening.dialogue.",
};

export default async function PodcastPage({
  searchParams,
}: {
  searchParams: Promise<{ conversation?: string }>;
}) {
  const params = await searchParams;
  const items = podcastItems();
  const chosen = (params.conversation ? podcastItem(params.conversation) : null) ?? items[0] ?? null;
  const missing = podcastMissing();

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
              Conversation
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-2xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Milestone listening.dialogue · point {PODCAST_POINT}
          </p>
          <h1 className="font-display text-display">Two people talking</h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            {chosen?.seconds
              ? `A ${Math.floor(chosen.seconds / 60)} minute ${Math.round(chosen.seconds % 60)} second conversation between two voices`
              : "A three-minute conversation between two voices"}{" "}
            at natural speed, nothing repeated and nothing on screen. Then {PODCAST_QUESTIONS}{" "}
            questions about what was said.
          </p>
        </header>

        <section aria-labelledby="bar-heading" className="mt-6 rounded-panel border border-border bg-card p-4">
          <h2 id="bar-heading" className="text-base font-semibold">
            The bar, and what this is not
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            <span className="font-medium text-foreground">listening.dialogue</span> asks for a
            three-minute conversation followed at 80% of its points. Eight of ten is recorded as met;
            five or fewer as failed; six or seven is unjudged.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            It is a scripted conversation read by two synthesised voices, not a podcast. There is no
            crosstalk, no laughing over the other person, no third speaker, and the recording is
            clean. A pass says fast two-person speech is followable; it does not say live audio with
            background noise is.
          </p>
        </section>

        {missing.length > 0 ? (
          <p className="mt-4 rounded-chip border border-destructive/40 bg-destructive/5 p-3 text-xs">
            Dropped for missing audio, wrong length or an incomplete question set:{" "}
            {missing.join(", ")}. Run <code>pnpm audio:podcast</code>.
          </p>
        ) : null}

        <section aria-labelledby="drill-heading" className="mt-8">
          <h2 id="drill-heading" className="sr-only">
            Listen
          </h2>
          {chosen ? (
            <PodcastDrill item={chosen} />
          ) : (
            <p className="rounded-panel border border-dashed border-border p-6 text-sm text-muted-foreground">
              No conversation has audio yet.
            </p>
          )}
        </section>

        <section aria-labelledby="evidence-heading" className="mt-8 border-t border-border pt-4">
          <h2 id="evidence-heading" className="text-sm font-semibold">
            What gets recorded
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            One row per question with{" "}
            <code className="break-words">
              kind: &quot;listening&quot;, point: &quot;{PODCAST_POINT}&quot;, exerciseId:
              &quot;pc-01.q.4&quot;
            </code>
            . Playback time is never recorded. Nothing is sent to a server.
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Like every drill here this is self-administered: the page arrives with the script and the
            answer key in it, so it can be read by anyone who opens the page source. The record is
            what was clicked, and the atlas treats it as such.
          </p>
        </section>
      </div>
    </main>
  );
}
