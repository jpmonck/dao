import Link from "next/link";
import { ExternalLink } from "lucide-react";

import { MainNav } from "@/components/layout/main-nav";
import { ReadingQueue } from "@/components/reading/ReadingQueue";
import { corpusSize, readingTable } from "@/lib/reading/corpus";

import {
  IMMERSION_RESOURCES,
  LEVEL_COPY,
  resourcesByKind,
  type ImmersionLevel,
} from "@/lib/immersion/catalog";
import { displaySerif } from "@/lib/fonts/display";

export const metadata = {
  title: "Immerse · Dao",
  description:
    "Free Chinese television, radio, podcasts, newspapers and classics, with an honest note on how hard each one is and how to use it.",
};

const LEVEL_STYLES: Record<ImmersionLevel, string> = {
  starter:
    "border-success/40 bg-success/10 text-success",
  growing:
    "border-warning/40 bg-warning/10 text-warning",
  native: "border-border bg-secondary text-foreground",
};

/** The ladder. A curated list is useless without an order to consume it in. */
const LADDER = [
  {
    step: "Background listening",
    detail:
      "Put on radio or a drama while you do something else. You are not decoding; you are letting the sound system install itself. No notes, no pausing, no guilt.",
    when: "from day one",
  },
  {
    step: "Comprehensible input",
    detail:
      "Content you understand 90–95% of. The unknown words are learnable because everything around them is known. If you understand less than that, the content is too hard and the time is wasted.",
    when: "after the first 300 words",
  },
  {
    step: "Extensive reading",
    detail:
      "Long texts at roughly 98% known words. This is where vocabulary turns into reading speed. Below that level the dictionary breaks the flow, and the flow is the whole point.",
    when: "after HSK 3–4",
  },
  {
    step: "Shadowing",
    detail:
      "Play a clip and speak along a half-second behind, copying rhythm and tone. Perception training improves production; production drills barely improve perception, so listen more than you repeat.",
    when: "once tones are stable",
  },
  {
    step: "Native content",
    detail:
      "News, drama and podcasts made with no allowance for you. Tolerate 2–3% unknown. This is the destination, and it stays hard for years — that is normal, not failure.",
    when: "HSK 6+",
  },
];

export default function ImmersePage() {
  const groups = resourcesByKind();
  const entries = readingTable();
  const size = corpusSize();

  return (
    <main className={`min-h-screen bg-background text-foreground ${displaySerif.variable}`}>
      <MainNav />
      <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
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
              Immerse
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-2xl space-y-3">
          <h1 className="font-display text-display">
            Immerse yourself, for free
          </h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            Nobody learned a language from a course alone. These are the free
            sources native speakers actually use — state television, podcasts,
            newspapers, the classics — with an honest note on how hard each one
            is. They are links, not embeds: they open on their own sites, under
            their own terms, and we do not rehost or proxy any of them.
          </p>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {IMMERSION_RESOURCES.length} sources, checked by hand. Availability
            changes: some Chinese broadcasters restrict streams outside mainland
            China, several sites carry ads, and a few need a free account. If a
            link stops working, that is the internet, not you.
          </p>
        </header>

        <section aria-labelledby="queue-intro-heading" className="mt-8">
          <h2 id="queue-intro-heading" className="text-lg font-semibold">
            Start with something you can actually read
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            {size.dialogues} course dialogues and {size.graded} graded pieces, each measured against
            the HSK vocabulary of your band. The queue below only offers text at 95% coverage or
            better and marks 98%+ as extensive. Anonymous readers see exactly the same queue; there
            is nothing to sign in for.
          </p>
        </section>

        <ReadingQueue entries={entries} />

        <section aria-labelledby="library-heading" className="mt-8 rounded-chip border border-border bg-card p-5">
          <h2 id="library-heading" className="text-lg font-semibold">
            Not ready for native material yet?
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            {size.dialogues} dialogues and {size.graded} graded pieces written for this course, each
            measured against the HSK vocabulary of your band, so you only see text you can actually
            read. Below HSK 3 that library is the input; the links below are where you go once it is
            too easy.
          </p>
          <Link
            href="/read"
            className="mt-3 inline-flex rounded-chip border border-border px-3 py-1.5 text-sm font-medium hover:bg-secondary"
          >
            Open the graded reader
          </Link>
        </section>

        <section aria-labelledby="ladder-heading" className="mt-10">
          <h2 id="ladder-heading" className="text-lg font-semibold">
            The order to use them in
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            A list of links is not a method. Content only teaches when it sits at
            the right distance from what you already know — too easy and it is
            entertainment, too hard and it is noise.
          </p>
          <ol className="mt-4 space-y-2">
            {LADDER.map((entry, index) => (
              <li
                key={entry.step}
                className="flex gap-4 rounded-chip border border-border bg-card p-4"
              >
                <span
                  aria-hidden="true"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border text-xs font-semibold tabular-nums text-muted-foreground"
                >
                  {index + 1}
                </span>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-baseline gap-2 font-medium">
                    {entry.step}
                    <span className="rounded-chip border border-border px-1.5 py-0.5 text-[10px] font-normal uppercase tracking-wide text-muted-foreground">
                      {entry.when}
                    </span>
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                    {entry.detail}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="key-heading" className="mt-8 rounded-chip border border-border bg-card p-4">
          <h2 id="key-heading" className="text-sm font-semibold">
            How to read the labels
          </h2>
          <dl className="mt-3 grid gap-2 sm:grid-cols-3">
            {(Object.keys(LEVEL_COPY) as ImmersionLevel[]).map((level) => (
              <div key={level} className={`rounded-chip border p-3 ${LEVEL_STYLES[level]}`}>
                <dt className="text-xs font-semibold uppercase tracking-wide">
                  {LEVEL_COPY[level].label}
                </dt>
                <dd className="mt-1 text-xs leading-relaxed opacity-90">
                  {LEVEL_COPY[level].note}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        {groups.map((group) => (
          <section key={group.kind} aria-labelledby={`${group.kind}-heading`} className="mt-10">
            <h2 id={`${group.kind}-heading`} className="text-lg font-semibold">
              {group.title}
            </h2>
            <ul className="mt-4 grid gap-3 md:grid-cols-2">
              {group.items.map((resource) => (
                <li key={resource.id}>
                  <article className="flex h-full flex-col rounded-chip border border-border bg-card p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="font-medium leading-tight">
                          {resource.hanzi ? (
                            <>
                              <span lang="zh-CN">{resource.hanzi}</span>
                              <span className="ml-2 text-sm font-normal text-muted-foreground">
                                {resource.name}
                              </span>
                            </>
                          ) : (
                            resource.name
                          )}
                        </h3>
                        {resource.pinyin ? (
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {resource.pinyin}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span
                          className={`rounded-chip border px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide ${LEVEL_STYLES[resource.level]}`}
                        >
                          {LEVEL_COPY[resource.level].label}
                        </span>
                        {resource.cost === "freemium" ? (
                          <span className="rounded-chip border border-border px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">
                            Freemium
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <p className="mt-3 text-sm leading-relaxed">{resource.what}</p>

                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                      <span className="font-medium text-foreground">How to use it: </span>
                      {resource.how}
                    </p>

                    {resource.caution ? (
                      <p className="mt-2 rounded-chip border border-border px-2.5 py-2 text-xs leading-relaxed text-muted-foreground">
                        {resource.caution}
                      </p>
                    ) : null}

                    <a
                      href={resource.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-3 inline-flex items-center gap-1.5 self-start rounded-chip border border-border px-2.5 py-1.5 text-sm font-medium hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                    >
                      Open {resource.name}
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="sr-only">(opens in a new tab)</span>
                    </a>
                  </article>
                </li>
              ))}
            </ul>
          </section>
        ))}

        <section aria-labelledby="next-heading" className="mt-12 border-t border-border pt-8">
          <h2 id="next-heading" className="text-lg font-semibold">
            What we do not do
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            We do not embed, proxy, download or rehost any of this. Streaming a
            broadcaster&apos;s player inside our page would break their terms and
            start failing the moment they changed a stream URL. Linking out keeps
            the relationship honest: their content, their site, their terms, your
            choice.
          </p>
          <nav aria-label="Related" className="mt-4 flex flex-wrap gap-2">
            <Link
              href="/characters"
              className="rounded-chip border border-border px-3 py-1.5 text-sm hover:bg-secondary"
            >
              Look up a character you met
            </Link>
            <Link
              href="/pronounce"
              className="rounded-chip border border-border px-3 py-1.5 text-sm hover:bg-secondary"
            >
              Train the tones you cannot hear yet
            </Link>
            <Link
              href="/hsk"
              className="rounded-chip border border-border px-3 py-1.5 text-sm hover:bg-secondary"
            >
              Back to the HSK spine
            </Link>
          </nav>
        </section>
      </div>
    </main>
  );
}
