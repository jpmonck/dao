import type { Metadata } from "next";
import Link from "next/link";

import { MainNav } from "@/components/layout/main-nav";
import { TimedReading } from "@/components/drills/TimedReading";
import {
  READING_PASSAGE_SECONDS,
  findReadingPassage,
  readingReadiness,
} from "@/lib/reading/passages";
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: "Timed reading · Dao",
  description:
    "Read a graded passage of 300 characters against the clock, then answer ten comprehension questions. The reading bar, measured.",
};

function parsePassage(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  return /^[a-z0-9-]{1,24}$/.test(raw) ? raw : undefined;
}

/**
 * Timed graded reading.
 *
 * `reading.sentences` is the rare milestone whose own evidence line is a
 * behaviour: *300 characters of graded text in four minutes, 90% comprehension*.
 * Nothing here is a proxy for it — the passage length is counted, the clock is
 * wall-clock, and the questions are about the text rather than about the level.
 *
 * What the page refuses to do is offer a passage shorter than the bar. Every
 * passage on it clears 300 characters, and the band printed beside the title is
 * the lowest band at which coverage clears 95%, measured rather than declared.
 */
export default async function ReadingPage({
  searchParams,
}: {
  searchParams: Promise<{ passage?: string }>;
}) {
  const { passage: passageParam } = await searchParams;
  const readiness = readingReadiness();
  const chosen =
    findReadingPassage(parsePassage(passageParam)) ?? readiness.usable[0] ?? null;

  return (
    <div className={`min-h-screen bg-background ${displaySerif.variable}`}>
      <MainNav />
      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            <li>
              <Link href="/drills" className="underline-offset-4 hover:underline">
                Drills
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="font-medium text-foreground">
              Timed reading
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-2xl space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Against the clock
          </p>
          <h1 className="font-display text-display">Timed reading</h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            Reading speed and comprehension are usually checked separately, which lets a
            slow, accurate reader and a fast, lost one both claim the same level. This
            does both at once: a passage of at least 300 characters, a clock you stop
            yourself, then ten questions. The milestone&rsquo;s bar is{" "}
            {Math.round(READING_PASSAGE_SECONDS / 60)} minutes for 300 characters at 90%
            comprehension, so the questions are the part that cannot be talked past.
          </p>
        </header>

        {readiness.usable.length === 0 ? (
          <p className="mt-6 rounded-chip border border-border bg-card p-4 text-sm text-muted-foreground">
            No passage in this checkout clears the 300-character bar. The corpus&rsquo;s
            longest is {readiness.longest} characters, so the drill would be a shorter,
            easier test wearing the milestone&rsquo;s name, and it is not offered.
          </p>
        ) : (
          <>
            <section aria-labelledby="passage-heading" className="mt-6">
              <h2 id="passage-heading" className="sr-only">
                Choose a passage
              </h2>
              <ul className="flex flex-wrap gap-2">
                {readiness.usable.map((entry) => {
                  const active = entry.id === chosen?.id;
                  return (
                    <li key={entry.id}>
                      <Link
                        href={`/drills/reading?passage=${entry.id}`}
                        aria-current={active ? "page" : undefined}
                        className={
                          active
                            ? "inline-flex rounded-chip border border-primary bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
                            : "inline-flex rounded-chip border border-border bg-card px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
                        }
                      >
                        <span lang="zh-CN">{entry.title}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>

            {chosen ? (
              <>
                <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                  Measured at band {chosen.band}: {Math.round(chosen.coverage[chosen.band - 1]! * 100)}%
                  of this passage is vocabulary from band {chosen.band} or below, which is
                  what makes it graded text rather than a dictionary exercise.{" "}
                  {chosen.names.length > 0
                    ? `${chosen.names.length} proper ${
                        chosen.names.length === 1 ? "noun is" : "nouns are"
                      } declared and not counted as unknown.`
                    : ""}
                </p>

                <section aria-labelledby="drill-heading" className="mt-6">
                  <h2 id="drill-heading" className="sr-only">
                    Timed reading drill
                  </h2>
                  <TimedReading passage={chosen} />
                </section>
              </>
            ) : null}
          </>
        )}

        <section className="mt-10 border-t border-border pt-6">
          <h2 className="text-sm font-semibold">What this does not test</h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Ten four-option questions are a sample of comprehension, not a summary: you
            can follow a passage and still miss the one detail a question turns on, and
            the reverse. The passage stays on screen while you answer, so this is
            comprehension of what you read rather than memory of it. And one passage is a
            sitting — the milestone&rsquo;s bar is met by this passage, not certified for
            the level. Only the first sitting on a passage counts as evidence, because
            after the answers are shown a second run measures this page.
          </p>
          <nav aria-label="Related" className="mt-3 flex flex-wrap gap-2">
            <Link
              href="/read"
              className="rounded-chip border border-border px-3 py-1.5 text-sm hover:bg-muted"
            >
              Read with measured coverage
            </Link>
            <Link
              href="/drills/vocabulary"
              className="rounded-chip border border-border px-3 py-1.5 text-sm hover:bg-muted"
            >
              Vocabulary size
            </Link>
            <Link
              href="/atlas"
              className="rounded-chip border border-border px-3 py-1.5 text-sm hover:bg-muted"
            >
              See the atlas
            </Link>
          </nav>
        </section>
      </main>
    </div>
  );
}
