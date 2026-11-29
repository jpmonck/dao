import type { Metadata } from "next";
import Link from "next/link";

import { MainNav } from "@/components/layout/main-nav";
import { WordSearch } from "@/components/vocabulary/WordSearch";
import { BAND_LABELS, HSK_BANDS, type HskBand } from "@/content/schema";
import { getUnits, getWords } from "@/lib/content/load";
import { cn } from "@/lib/utils";
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: "Vocabulary | Dao",
  description:
    "Browse all 10,940 words of the 2025 HSK syllabus by band, or search by hanzi, pinyin, or English.",
};

const PAGE_SIZE = 60;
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
  return page <= 1 ? `/vocabulary?band=${band}` : `/vocabulary?band=${band}&page=${page}`;
}

export default async function VocabularyPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const band = parseBand(params.band);
  const bandWords = getWords(band);
  const totalPages = Math.max(1, Math.ceil(bandWords.length / PAGE_SIZE));
  const page = parsePage(params.page, totalPages);
  const start = (page - 1) * PAGE_SIZE;
  const words = bandWords.slice(start, start + PAGE_SIZE);
  const unitIndex = new Map(getUnits(band).map((unit) => [unit.id, unit.index]));

  return (
    <main className={`min-h-screen bg-background text-foreground ${displaySerif.variable}`}>
      <MainNav />
      <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
        <header className="max-w-2xl space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            HSK 3.0 / 2025 syllabus
          </p>
          <h1 className="font-display text-display">Vocabulary</h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            Every word in the spine, straight from the syllabus and open
            dictionaries. No account needed to browse.
          </p>
        </header>

        <WordSearch />

        <nav aria-label="Bands" className="mt-8 flex flex-wrap gap-2">
          {HSK_BANDS.map((value) => {
            const active = value === band;
            return (
              <Link
                key={value}
                href={`/vocabulary?band=${value}`}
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

        <section aria-labelledby="band-words-heading" className="mt-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="band-words-heading" className="text-h2 font-semibold">
              {BAND_LABELS[band]} words
            </h2>
            <p className="text-sm text-muted-foreground">
              {numberFormat.format(bandWords.length)} words · page {page} of {totalPages}
            </p>
          </div>

          {words.length > 0 ? (
            <ul className="list-section mt-4 grid gap-2 sm:grid-cols-2">
              {words.map((word) => {
                const index = unitIndex.get(word.unitId);
                return (
                  <li key={word.id} className="rounded-chip border border-border bg-card p-3">
                    <Link
                      href={`/vocabulary/${word.id}`}
                      className="block rounded-chip focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                        <span lang="zh-CN" className="text-lg font-medium">
                          {word.hanzi}
                        </span>
                        <span className="text-sm text-muted-foreground">{word.pinyin}</span>
                      </span>
                      <span className="mt-1 block text-sm leading-snug">
                        {word.meanings[0] ?? "No English gloss recorded"}
                      </span>
                      <span className="mt-1 block text-xs text-muted-foreground">
                        {index ? `Unit ${index}` : "Unit"} ·{" "}
                        {word.pos.length > 0 ? word.pos.join(", ") : "word"}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-muted-foreground">
              No words are recorded for this band yet.
            </p>
          )}

          {totalPages > 1 ? (
            <nav aria-label="Vocabulary pages" className="mt-6 flex items-center justify-between gap-3">
              {page > 1 ? (
                <Link href={pageHref(band, page - 1)} className="rounded-chip border border-border px-3 py-1.5 text-sm font-medium hover:bg-secondary">
                  Previous
                </Link>
              ) : (
                <span aria-hidden="true" />
              )}
              <span className="text-xs tabular-nums text-muted-foreground">
                {numberFormat.format(start + 1)}–
                {numberFormat.format(Math.min(start + PAGE_SIZE, bandWords.length))} of{" "}
                {numberFormat.format(bandWords.length)}
              </span>
              {page < totalPages ? (
                <Link href={pageHref(band, page + 1)} className="rounded-chip border border-border px-3 py-1.5 text-sm font-medium hover:bg-secondary">
                  Next
                </Link>
              ) : (
                <span aria-hidden="true" />
              )}
            </nav>
          ) : null}
        </section>
      </div>
    </main>
  );
}
