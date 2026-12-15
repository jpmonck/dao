import type { Metadata } from "next";
import Link from "next/link";

import { ReportDrill } from "@/components/drills/ReportDrill";
import { reportItems, reportItem, reportsMissing } from "@/lib/reading/reports";
import { REPORT_QUESTIONS, REPORT_PASS } from "@/lib/reading/reports-shared";
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: "News report",
  description:
    "A 400-character news report read once, then ten questions with the text off the screen.",
};

export default async function ReportPage({
  searchParams,
}: {
  searchParams: Promise<{ report?: string }>;
}) {
  const params = await searchParams;
  const items = reportItems();
  const chosen = (params.report ? reportItem(params.report) : null) ?? items[0] ?? null;
  const missing = reportsMissing();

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
              News report
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-2xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Reading · news report
          </p>
          <h1 className="font-display text-display">A news report</h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            Four hundred characters of reportage, read once, then {REPORT_QUESTIONS} questions on it
            with the text off the screen. No glossary, no pinyin, and nothing timed.
          </p>
        </header>

        <section aria-labelledby="bar-heading" className="mt-6 rounded-panel border border-border bg-card p-4">
          <h2 id="bar-heading" className="text-base font-semibold">
            The bar, and what is missing from it
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            <span className="font-medium text-foreground">The goal</span> asks for a 400-character
            report summarised with 85% of its key facts. A summary cannot be graded in a browser, so
            this drill asks the facts directly: {REPORT_PASS} of {REPORT_QUESTIONS} counts as met, six
            or fewer as missed, and seven or eight counts for neither.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            That substitution is not free. Answering ten questions is easier than writing a
            five-sentence summary, so a pass is proof the report was understood, not proof a summary
            would be well made. It is also harder to bluff, because there is nothing to hand in but
            the answer. The report is written for this drill, not taken from a newspaper.
          </p>
        </section>

        {missing.length > 0 ? (
          <p className="mt-4 rounded-chip border border-destructive/40 bg-destructive/5 p-3 text-xs">
            {missing.length === 1 ? "One report is" : `${missing.length} reports are`} not ready
            yet, so {missing.length === 1 ? "it is" : "they are"} left out. Nothing incomplete is
            shown as a finished report.
          </p>
        ) : null}

        <section aria-labelledby="drill-heading" className="mt-8">
          <h2 id="drill-heading" className="sr-only">
            Read
          </h2>
          {chosen ? (
            <ReportDrill item={chosen} />
          ) : (
            <p className="rounded-panel border border-dashed border-border p-6 text-sm text-muted-foreground">
              No report is ready yet.
            </p>
          )}
        </section>

        <section aria-labelledby="evidence-heading" className="mt-8 border-t border-border pt-4">
          <h2 id="evidence-heading" className="text-sm font-semibold">
            What gets recorded
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Your answers are scored in this browser and nowhere else. Nothing is sent to a server,
            and no reading time is recorded: the answers are the evidence.
          </p>
        </section>
      </div>
    </div>
  );
}
