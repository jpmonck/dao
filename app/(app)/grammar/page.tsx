import type { Metadata } from "next";
import Link from "next/link";

import { GrammarSearch } from "@/components/grammar/GrammarSearch";
import { BAND_LABELS, HSK_BANDS, type HskBand } from "@/content/schema";
import { getGrammarPoints } from "@/lib/content/load";
import { grammarTitle } from "@/lib/grammar/display";
import { cn } from "@/lib/utils";
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: "Grammar",
  description:
    "All 593 grammar points of the 2025 HSK syllabus, with official patterns and examples. Browse by band or search in Chinese or English.",
};

const PAGE_SIZE = 24;
const numberFormat = new Intl.NumberFormat("en-US");

function parseBand(value: string | string[] | undefined): HskBand {
  const raw = Array.isArray(value) ? value[0] : value;
  const parsed = Number(raw);
  return HSK_BANDS.includes(parsed as HskBand) ? (parsed as HskBand) : 1;
}

function parsePage(value: string | string[] | undefined, totalPages: number): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const parsed = Math.floor(Number(raw));
  if (!Number.isFinite(parsed) || parsed < 1) return 1;
  return Math.min(parsed, Math.max(1, totalPages));
}

function pageHref(band: HskBand, page: number): string {
  return page <= 1 ? `/grammar?band=${band}` : `/grammar?band=${band}&page=${page}`;
}

export default async function GrammarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const band = parseBand(params.band);
  const points = getGrammarPoints(band);
  const totalPages = Math.max(1, Math.ceil(points.length / PAGE_SIZE));
  const page = parsePage(params.page, totalPages);
  const start = (page - 1) * PAGE_SIZE;
  const visible = points.slice(start, start + PAGE_SIZE);
  const categories = Array.from(new Set(points.map((point) => point.categoryEnglish)));
  const traps = points.filter((point) => point.trap).length;

  return (
    <div className={`min-h-surface bg-background text-foreground ${displaySerif.variable}`}>
      <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
        <header className="max-w-2xl space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            HSK 3.0 / 2025 syllabus
          </p>
          <h1 className="font-display text-display">Grammar</h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            Every grammar point in the course, with the official pattern and example.
            Explanations marked as drafts are our plain-language reading, not an
            official translation.
          </p>
        </header>

        <GrammarSearch />

        <nav aria-label="Bands" className="mt-8 flex flex-wrap gap-2">
          {HSK_BANDS.map((value) => {
            const active = value === band;
            return (
              <Link
                key={value}
                href={`/grammar?band=${value}`}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border hover:bg-secondary",
                )}
              >
                {BAND_LABELS[value]}
              </Link>
            );
          })}
        </nav>

        <p className="mt-4 text-sm text-muted-foreground">
          {numberFormat.format(points.length)} points in {BAND_LABELS[band]} ·{" "}
          {categories.length} {categories.length === 1 ? "category" : "categories"}
          {traps > 0 ? ` · ${numberFormat.format(traps)} name the usual mistake` : null}
        </p>

        {visible.length === 0 ? (
          <p className="mt-8 rounded-chip border border-dashed border-border p-6 text-sm text-muted-foreground">
            This band has no grammar points.
          </p>
        ) : (
          <ul className="list-section mt-4 space-y-3">
            {visible.map((point) => (
              <li key={point.id}>
                <Link
                  href={`/grammar/${point.id}`}
                  className="block rounded-panel border border-border bg-card p-4 transition-colors hover:bg-secondary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <h2 lang="zh-CN" className="text-lg font-semibold">
                        {grammarTitle(point.title)}
                      </h2>
                      {point.titleEnglish ? (
                        <span className="text-sm text-muted-foreground">{point.titleEnglish}</span>
                      ) : null}
                    </div>
                    <span className="flex items-center gap-2">
                      {point.trap ? (
                        <span className="rounded-full border border-warning/40 bg-warning/5 px-2 py-0.5 text-xs text-foreground/80">
                          Usual mistake
                        </span>
                      ) : null}
                      <span className="rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">
                        {point.categoryEnglish}
                      </span>
                    </span>
                  </div>
                  {point.pattern ? (
                    <p className="mt-1 text-sm text-foreground/80">{point.pattern}</p>
                  ) : null}
                  {point.examples[0] ? (
                    <p className="mt-2">
                      <span lang="zh-CN" className="text-base">
                        {point.examples[0].zh}
                      </span>
                      {point.examples[0].en ? (
                        <span className="ml-2 text-sm text-muted-foreground">
                          {point.examples[0].en}
                        </span>
                      ) : null}
                    </p>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        )}

        {totalPages > 1 ? (
          <nav aria-label="Pagination" className="mt-6 flex items-center justify-between gap-3">
            {page > 1 ? (
              <Link
                href={pageHref(band, page - 1)}
                className="rounded-chip border border-border px-3 py-1.5 text-sm font-medium hover:bg-secondary"
              >
                Previous
              </Link>
            ) : (
              <span />
            )}
            <span className="text-sm text-muted-foreground">
              Page {page} of {totalPages}
            </span>
            {page < totalPages ? (
              <Link
                href={pageHref(band, page + 1)}
                className="rounded-chip border border-border px-3 py-1.5 text-sm font-medium hover:bg-secondary"
              >
                Next
              </Link>
            ) : (
              <span />
            )}
          </nav>
        ) : null}

        <p className="mt-8 text-sm text-muted-foreground">
          Practice these patterns in{" "}
          <Link
            href={`/drills/grammar?band=${band}`}
            className="font-medium text-primary underline underline-offset-4"
          >
            the grammar drill
          </Link>
          , which draws its sentences from the same official examples.
        </p>
      </div>
    </div>
  );
}
