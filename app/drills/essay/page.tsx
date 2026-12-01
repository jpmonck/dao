import type { Metadata } from "next";
import Link from "next/link";

import { EssayDrill } from "@/components/drills/EssayDrill";
import { essayItem, essayItems, essaysMissing } from "@/lib/reading/essays";
import { ESSAY_POINT, ESSAY_QUESTIONS } from "@/lib/reading/essays-shared";
import { MainNav } from "@/components/layout/main-nav";
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: "Classical register · Dao",
  description:
    "A modern essay quoting classical constructions, and ten questions on what each one does. Milestone grammar.formal.",
};

export default async function EssayPage({
  searchParams,
}: {
  searchParams: Promise<{ essay?: string }>;
}) {
  const params = await searchParams;
  const items = essayItems();
  const chosen = (params.essay ? essayItem(params.essay) : null) ?? items[0] ?? null;
  const missing = essaysMissing();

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
              Classical register
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-2xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Milestone grammar.formal · point {ESSAY_POINT}
          </p>
          <h1 className="font-display text-display">
            文言 inside a modern essay
          </h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            A newspaper column that quotes classical patterns the way columnists actually do, then{" "}
            {ESSAY_QUESTIONS} questions on what each construction does in its sentence.
          </p>
        </header>

        <section aria-labelledby="bar-heading" className="mt-6 rounded-panel border border-border bg-card p-4">
          <h2 id="bar-heading" className="text-base font-semibold">
            The bar, and why the wrong answers are plausible
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            <span className="font-medium text-foreground">grammar.formal</span> asks you to annotate ten
            classical constructions in a modern essay and paraphrase each. Nine of ten is recorded as
            met, six or fewer as failed, seven or eight is unjudged.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            Every distractor is the modern reading of the character in question — 未尝 taken as a plain
            negative, 但 taken as &quot;but&quot;, 至于 taken as &quot;up to&quot;. These are the
            misreadings that make formal prose feel harder than it is, so a wrong answer is the
            milestone failing rather than a trick. Writing classical prose yourself is not tested, and
            the record says so.
          </p>
        </section>

        {missing.length > 0 ? (
          <p className="mt-4 rounded-chip border border-destructive/40 bg-destructive/5 p-3 text-xs">
            Dropped for being short or for quoting a phrase the essay does not contain:{" "}
            {missing.join(", ")}.
          </p>
        ) : null}

        <section aria-labelledby="drill-heading" className="mt-8">
          <h2 id="drill-heading" className="sr-only">
            Read
          </h2>
          {chosen ? (
            <EssayDrill item={chosen} />
          ) : (
            <p className="rounded-panel border border-dashed border-border p-6 text-sm text-muted-foreground">
              No essay is ready yet.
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
              kind: &quot;reading&quot;, point: &quot;{ESSAY_POINT}&quot;, exerciseId:
              &quot;gf-01.q.4&quot;
            </code>
            . Nothing is sent to a server.
          </p>
        </section>
      </div>
    </main>
  );
}
