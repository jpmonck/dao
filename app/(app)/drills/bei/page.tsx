import type { Metadata } from "next";
import Link from "next/link";

import { BeiDrill } from "@/components/drills/BeiDrill";
import { generateBeiItems } from "@/lib/drills/bei";
import { MainNav } from "@/components/layout/main-nav";
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: "把 / 被 transformations · Dao",
  description:
    "Fifteen sentences converted into 把 or 被 forms. Four renderings each, one grammatical, with the failure mode named for each distractor.",
};

const SEEDS = [1, 2, 3] as const;

function parseSeed(value: string | undefined): number {
  const number = Number(value ?? "1");
  return Number.isSafeInteger(number) ? number : 1;
}

export default async function BeiDrillPage({
  searchParams,
}: {
  searchParams: Promise<{ seed?: string }>;
}) {
  const params = await searchParams;
  const seed = parseSeed(params.seed);

  const items = generateBeiItems({ seed });
  const corpusItems = items.filter((item) => item.source === "corpus").length;
  const authoredItems = items.length - corpusItems;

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
              把 and 被
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-2xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Milestone grammar.bei · point bei.transform
          </p>
          <h1 className="font-display text-display">
            把 and 被 transformations
          </h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            Fifteen ordinary subject–verb–object or topic–comment sentences. For each, choose the one
            grammatical 把 or 被 rendering. The other three are the mistakes the construction actually
            invites: the marker in the wrong slot, 被 on a bare or unpassivisable verb, a dropped result
            or place complement, swapped doer and object, or a bare verb with no endpoint.
          </p>
        </header>

        <section
          aria-labelledby="not-measured-heading"
          className="mt-6 rounded-panel border border-warning/40 bg-warning/10 p-4 text-warning"
        >
          <h2 id="not-measured-heading" className="text-base font-semibold">
            What this does not measure
          </h2>
          <p className="mt-1 text-sm leading-relaxed">
            Choosing among four renderings is recognition, not production. A right answer shows that
            you can spot a well-formed 把/被 sentence; it does not show that you can write one on
            demand. The milestone's evidence also asks you to explain when 把, 被, or neither is
            preferred, and that half is only sampled by the one-line reason shown after each answer —
            it is never elicited from you. Say the preference out loud before you move on.
          </p>
        </section>

        <section
          aria-labelledby="bank-heading"
          className="mt-6 rounded-panel border border-border bg-card p-4"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="bank-heading" className="text-base font-semibold">
              The bank
            </h2>
            <p className="text-sm text-muted-foreground">
              {items.length} items · {corpusItems} corpus · {authoredItems} authored
            </p>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            The corpus prompts are official HSK 3–6 examples with the construction unwound back into an
            ordinary sentence; their grammatical option is the official sentence itself (the one
            exception uses 将 in the source, the formal twin of 把). The authored prompts are marked
            as authored after you answer. Every item&apos;s id, band and source are visible in the drill.
          </p>

          <nav aria-label="Choose a seeded order" className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">Seeded order</span>
            {SEEDS.map((entry) => {
              const active = entry === seed;
              return (
                <Link
                  key={entry}
                  href={`/drills/bei?seed=${entry}`}
                  aria-current={active ? "page" : undefined}
                  className={
                    active
                      ? "rounded-chip bg-primary px-2.5 py-1 text-sm font-medium text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                      : "rounded-chip border border-border bg-background px-2.5 py-1 text-sm font-medium text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  }
                >
                  {entry}
                </Link>
              );
            })}
          </nav>
        </section>

        <section aria-labelledby="drill-heading" className="mt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="drill-heading" className="text-h3 font-semibold">
              Practise
            </h2>
            <p className="text-sm text-muted-foreground">
              {items.length} items · seed {seed}
            </p>
          </div>

          <div className="mt-4">
            <BeiDrill items={items} />
          </div>
        </section>

        <section aria-labelledby="evidence-heading" className="mt-8 border-t border-border pt-4">
          <h2 id="evidence-heading" className="text-sm font-semibold">
            What gets recorded
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Each answer appends one row to this browser&apos;s practice log:{" "}
            <code className="break-words">
              at, kind: &quot;grammar&quot;, band, correct, point: &quot;bei.transform&quot;, exerciseId
            </code>
            . The progress line is read back from that log by filtering{" "}
            <code>kind === &quot;grammar&quot;</code> and{" "}
            <code>point === &quot;bei.transform&quot;</code>, and counts distinct exercise ids. Nothing is
            sent to a server; clearing this site&apos;s data clears the evidence with it.
          </p>
        </section>
      </div>
    </main>
  );
}