import type { Metadata } from "next";
import Link from "next/link";

import { ComplementDrill } from "@/components/drills/ComplementDrill";
import { generateComplementItems, complementFailureCounts, complementKindCounts } from "@/lib/drills/complements";
import { COMPLEMENT_FAILURE_LABELS } from "@/lib/drills/complements-grade";
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: "Result, direction and ability endings",
  description:
    "Fifteen sentences rewritten with the right ending for the result, direction or ability. Four choices each, one correct, with the mistake named for every wrong option.",
};

const SEEDS = [1, 2, 3] as const;

function parseSeed(value: string | undefined): number {
  const number = Number(value ?? "1");
  return Number.isSafeInteger(number) ? number : 1;
}

/**
 * The complement drill.
 *
 * `grammar.complements` asks for fifteen sentences rewritten with the right
 * complement, plus a narrated sequence using directionals. This page does the
 * first half and says so: the narration half is not measured anywhere yet, and
 * a page that implied otherwise would be the exact kind of quiet overstatement
 * the atlas is built to avoid.
 */
export default async function ComplementDrillPage({
  searchParams,
}: {
  searchParams: Promise<{ seed?: string }>;
}) {
  const params = await searchParams;
  const seed = parseSeed(params.seed);

  const items = generateComplementItems({ seed });
  const kinds = complementKindCounts();
  const failures = complementFailureCounts();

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
              Verb endings
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-2xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Grammar · verb endings
          </p>
          <h1 className="font-display text-display">
            Result, direction and ability endings
          </h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            Fifteen plain sentences, each with an English gloss that fixes what happened. Choose the
            rewrite with the right ending: one that shows the result (完, 好, 到, 见, 懂), the
            direction (来, 去, 起来, 出来, 下去), or whether it can be done at all (看得懂,
            听不懂). The other three options are the mistakes learners make — leaving the verb
            alone with no result, adding the wrong ending, putting 得 or 不 in the wrong spot,
            choosing 来 or 去 from the wrong side, or writing 的 where 得 belongs.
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
            Choosing among four rewrites is recognition, not production — it cannot show that you can
            write 想不出来 when the moment comes. The goal&rsquo;s second half, narrating a
            sequence with direction words, is not tested here at all: no page does it yet, and this one
            will not pretend otherwise.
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
              {items.length} items · {kinds.result} result · {kinds.direction} direction ·{" "}
              {kinds.potential} ability
            </p>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Every item was written for this drill, not taken from the syllabus, and each is labelled
            as written-for-practice after you answer. Each wrong option is built around one
            mistake:{" "}
            {Object.entries(failures)
              .map(([mode, count]) => `${COMPLEMENT_FAILURE_LABELS[mode as keyof typeof COMPLEMENT_FAILURE_LABELS]} (${count})`)
              .join(", ")}
            .
          </p>

          <nav aria-label="Choose a practice order" className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">Order</span>
            {SEEDS.map((entry) => {
              const active = entry === seed;
              return (
                <Link
                  key={entry}
                  href={`/drills/complements?seed=${entry}`}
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
              {items.length} items
            </p>
          </div>

          <div className="mt-4">
            <ComplementDrill items={items} />
          </div>
        </section>

        <section aria-labelledby="evidence-heading" className="mt-8 border-t border-border pt-4">
          <h2 id="evidence-heading" className="text-sm font-semibold">
            What gets recorded
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Every answer is scored in this browser, and progress counts distinct items answered.
            Nothing is sent to a server; clearing this site&apos;s data clears the evidence with it.
            The atlas can only <em>rule the goal out</em> from this drill — near-chance choices
            across fifteen items show it is not there yet, but picking the right rewrite is not the
            same as producing one yourself.
          </p>
        </section>
      </div>
    </div>
  );
}
