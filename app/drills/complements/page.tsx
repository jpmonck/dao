import type { Metadata } from "next";
import Link from "next/link";

import { ComplementDrill } from "@/components/drills/ComplementDrill";
import { generateComplementItems, complementFailureCounts, complementKindCounts } from "@/lib/drills/complements";
import { COMPLEMENT_FAILURE_LABELS, COMPLEMENTS_POINT } from "@/lib/drills/complements-grade";
import { MainNav } from "@/components/layout/main-nav";
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: "Complements of result, direction and possibility · Dao",
  description:
    "Fifteen sentences rewritten with the right 结果/趋向/可能补语. Four rewrites each, one grammatical, with the failure named for every distractor.",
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
              Complements
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-2xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Milestone grammar.complements · point {COMPLEMENTS_POINT}
          </p>
          <h1 className="font-display text-display">
            Complements of result, direction and possibility
          </h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            Fifteen plain sentences, each with an English gloss that fixes what happened. Choose the
            rewrite that says it with the right complement: a result (完, 好, 到, 见, 懂), a direction
            (来, 去, 起来, 出来, 下去), or a potential (看得懂, 听不懂). The other three are the errors
            the system invites — a bare verb with no outcome, a complement that encodes the wrong
            one, 得 or 不 in the wrong slot, 来 and 去 chosen from the wrong side, or 得 written as 的.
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
            write 想不出来 when the moment comes. The milestone&rsquo;s second half, narrating a
            sequence with directionals, is not tested here at all: no page does it yet, and this one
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
              {kinds.potential} potential
            </p>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Every item is authored for this drill and labelled as authored after you answer. The
            syllabus ships no complement transformation set, so there is no corpus provenance to
            claim. Each distractor carries exactly one failure mode:{" "}
            {Object.entries(failures)
              .map(([mode, count]) => `${COMPLEMENT_FAILURE_LABELS[mode as keyof typeof COMPLEMENT_FAILURE_LABELS]} (${count})`)
              .join(", ")}
            .
          </p>

          <nav aria-label="Choose a seeded order" className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">Seeded order</span>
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
              {items.length} items · seed {seed}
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
            Each answer appends one row to this browser&apos;s practice log:{" "}
            <code className="break-words">
              at, kind: &quot;grammar&quot;, band, correct, point: &quot;{COMPLEMENTS_POINT}&quot;,
              exerciseId
            </code>
            . The progress line counts distinct exercise ids under that point. Nothing is sent to a
            server; clearing this site&apos;s data clears the evidence with it. The atlas can only{" "}
            <em>rule the milestone out</em> from this drill — near-chance choices across fifteen items
            are a real falsification, but picking the right rewrite is not the same as rewriting.
          </p>
        </section>
      </div>
    </main>
  );
}
