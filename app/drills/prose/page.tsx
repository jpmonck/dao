import type { Metadata } from "next";
import Link from "next/link";

import { ProseReadingDrill } from "@/components/drills/ProseReadingDrill";
import { askableProseItems, proseItem, proseItems } from "@/lib/reading/prose";
import {
  PROSE_CHAR_PASS,
  PROSE_CHAR_QUESTIONS,
  PROSE_POINT,
  PROSE_WORD_QUESTIONS,
} from "@/lib/reading/prose-shared";
import { MainNav } from "@/components/layout/main-nav";
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: "Literary page · Dao",
  description:
    "A page of modern prose, asked about character by character and word by word. Milestone script.char-3500.",
};

export default async function ProsePage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const params = await searchParams;
  const all = proseItems();
  const usable = askableProseItems();
  const chosen = (params.page ? proseItem(params.page) : null) ?? usable[0] ?? null;
  const dropped = all.filter((item) => !usable.includes(item));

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
              Literary page
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-2xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Milestone script.char-3500 · point {PROSE_POINT}
          </p>
          <h1 className="font-display text-display">A page of prose</h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            The bar is a page of a modern novel read with under 3% unknown characters. This is a page
            written for the test, about its length, with no glossary — {PROSE_CHAR_QUESTIONS}{" "}
            characters asked by pronunciation and {PROSE_WORD_QUESTIONS} words asked by sense.
          </p>
        </header>

        <section aria-labelledby="bar-heading" className="mt-6 rounded-panel border border-border bg-card p-4">
          <h2 id="bar-heading" className="text-base font-semibold">
            Why the characters are all rare
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Every character asked about is from the page&apos;s tail — band 6 or 7 in the syllabus,
            beyond the 1,800 you would already have. A sample drawn evenly through the page would be
            almost all common characters and would report near-perfect recognition for someone who
            stalls on every rare one.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            The bar converts back to the milestone&apos;s own number. On this page a fifth of the
            characters are tail characters, so {PROSE_CHAR_PASS} of{" "}
            {PROSE_CHAR_QUESTIONS} of them is about 2.3% unknown across the page, inside the 3% the
            milestone asks for. Missing {PROSE_CHAR_QUESTIONS - PROSE_CHAR_PASS + 2} is about 3.5%
            and is recorded as failed. One page is one observation: a pass says this page was read,
            not that novels are now easy.
          </p>
        </section>

        {dropped.length > 0 ? (
          <p className="mt-4 rounded-chip border border-destructive/40 bg-destructive/5 p-3 text-xs">
            Dropped for a short sample: {dropped.map((item) => item.id).join(", ")}. A page needs{" "}
            {PROSE_CHAR_QUESTIONS} askable tail characters and {PROSE_WORD_QUESTIONS} glossable words.
          </p>
        ) : null}

        <section aria-labelledby="drill-heading" className="mt-8">
          <h2 id="drill-heading" className="sr-only">
            Read
          </h2>
          {chosen ? (
            <ProseReadingDrill item={chosen} />
          ) : (
            <p className="rounded-panel border border-dashed border-border p-6 text-sm text-muted-foreground">
              No page has a full sample yet.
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
              kind: &quot;reading&quot;, point: &quot;{PROSE_POINT}&quot;, exerciseId:
              &quot;pr-01.c.7&quot;
            </code>
            . Characters and words are judged together, because one without the other can pass a text
            nobody read. Nothing is sent to a server.
          </p>
        </section>
      </div>
    </main>
  );
}
