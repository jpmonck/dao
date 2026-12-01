import type { Metadata } from "next";
import Link from "next/link";

import { NewsListeningDrill } from "@/components/drills/NewsListeningDrill";
import { broadcastItems, broadcastMissing, broadcastItem } from "@/lib/listening/news";
import { NEWS_LISTEN_POINT, NEWS_LISTEN_QUESTIONS } from "@/lib/listening/news-shared";
import { MainNav } from "@/components/layout/main-nav";
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: "News bulletin · Dao",
  description:
    "Two-minute news bulletins at natural speed with no transcript, and six questions on each. Milestone listening.news.",
};

export default async function NewsListeningPage({
  searchParams,
}: {
  searchParams: Promise<{ bulletin?: string }>;
}) {
  const params = await searchParams;
  const items = broadcastItems();
  const missing = broadcastMissing();
  const chosen = (params.bulletin ? broadcastItem(params.bulletin) : null) ?? items[0] ?? null;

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
              News bulletin
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-2xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Milestone listening.news · point {NEWS_LISTEN_POINT}
          </p>
          <h1 className="font-display text-display">News bulletin</h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            A two-minute bulletin read straight through, then {NEWS_LISTEN_QUESTIONS} questions. No
            transcript while you listen, no vocabulary list, and the questions are in English so this
            stays a listening test.
          </p>
        </header>

        <section
          aria-labelledby="bar-heading"
          className="mt-6 rounded-panel border border-border bg-card p-4"
        >
          <h2 id="bar-heading" className="text-base font-semibold">
            The bar, and what this is not
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            <span className="font-medium text-foreground">listening.news</span> asks for six
            questions on an unseen two-minute broadcast, no transcript. Five of six is recorded as
            met; two or fewer is recorded as failed; three or four is unjudged.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            It is not a real broadcast: the bulletin is written for this drill and read by a
            synthesised voice. That removes the background noise, the accents and the interruptions
            of live radio, so a pass here is evidence about following unscripted-speed news content,
            not proof that the radio is suddenly transparent.
          </p>
        </section>

        <section
          aria-labelledby="bulletins-heading"
          className="mt-6 rounded-panel border border-border bg-card p-4"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="bulletins-heading" className="text-base font-semibold">
              Bulletins
            </h2>
            <p className="text-sm text-muted-foreground">{items.length} with audio</p>
          </div>
          <nav aria-label="Choose a bulletin" className="mt-3 flex flex-wrap gap-2">
            {items.map((item) => (
              <Link
                key={item.id}
                href={`/drills/news-listening?bulletin=${item.id}`}
                aria-current={chosen?.id === item.id ? "page" : undefined}
                className={
                  chosen?.id === item.id
                    ? "rounded-chip bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
                    : "rounded-chip border border-border bg-background px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
                }
              >
                {item.title}
              </Link>
            ))}
          </nav>
          {missing.length > 0 ? (
            <p className="mt-2 rounded-chip border border-destructive/40 bg-destructive/5 p-3 text-xs">
              Dropped for missing audio or an incomplete question set: {missing.join(", ")}. Run{" "}
              <code>pnpm audio:news</code>.
            </p>
          ) : null}
        </section>

        <section aria-labelledby="drill-heading" className="mt-8">
          <h2 id="drill-heading" className="sr-only">
            Listen
          </h2>
          {chosen ? (
            <NewsListeningDrill item={chosen} />
          ) : (
            <p className="rounded-panel border border-dashed border-border p-6 text-sm text-muted-foreground">
              No bulletin has audio yet.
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
              kind: &quot;listening&quot;, point: &quot;{NEWS_LISTEN_POINT}&quot;, exerciseId:
              &quot;bc-01.q.3&quot;
            </code>
            . Playback time is never recorded: the atlas treats answers as evidence and listening
            time as nothing. Nothing is sent to a server.
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Like every drill here this is self-administered: the page arrives with the script and the
            answer key in it, so both can be read in the page source. The record is what was clicked.
          </p>
        </section>
      </div>
    </main>
  );
}
