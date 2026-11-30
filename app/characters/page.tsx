import Link from "next/link";

import { MainNav } from "@/components/layout/main-nav";

import { CharacterBrowser } from "@/components/characters/CharacterBrowser";
import type { HskBand } from "@/content/schema";
import { canonicalRadical } from "@/lib/characters/radicals";
import {
  getCharacterIndexStats,
  listCharacters,
  listRadicals,
} from "@/lib/content/load";
import { displaySerif } from "@/lib/fonts/display";

/** Counts are English copy: pin the locale rather than inherit the runtime's. */
const numberFormat = new Intl.NumberFormat("en-US");

const BANDS = [1, 2, 3, 4, 5, 6, 7] as const;
const PAGE_SIZE = 120;

const BAND_LABELS: Record<number, string> = {
  1: "HSK 1",
  2: "HSK 2",
  3: "HSK 3",
  4: "HSK 4",
  5: "HSK 5",
  6: "HSK 6",
  7: "HSK 7-9",
};

function parseBand(raw: string | undefined): HskBand | undefined {
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > 7) return undefined;
  return value as HskBand;
}

export const metadata = {
  title: "Characters · Dao",
  description:
    "Every Chinese character with a recorded meaning, ordered by frequency, with its radical, phonetic component and how reliable that sound hint is.",
};

export default async function CharactersPage({
  searchParams,
}: {
  searchParams: Promise<{ band?: string; radical?: string; page?: string }>;
}) {
  const params = await searchParams;
  const band = parseBand(params.band);
  const radical = canonicalRadical(params.radical?.trim() || null) ?? undefined;
  const pageRaw = Number(params.page ?? "1");
  const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.trunc(pageRaw) : 1;

  const stats = getCharacterIndexStats();
  const { total, rows } = listCharacters({
    band,
    radical,
    offset: (page - 1) * PAGE_SIZE,
    limit: PAGE_SIZE,
  });
  const radicals = listRadicals();
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const buildHref = (overrides: { band?: HskBand; radical?: string; page?: number }) => {
    const next = new URLSearchParams();
    const b = overrides.band !== undefined ? overrides.band : band;
    const r = overrides.radical !== undefined ? overrides.radical : radical;
    const p = overrides.page ?? 1;
    if (b !== undefined) next.set("band", String(b));
    if (r) next.set("radical", r);
    if (p > 1) next.set("page", String(p));
    const query = next.toString();
    return query ? `/characters?${query}` : "/characters";
  };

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
              Characters
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-2xl space-y-3">
          <h1 className="font-display text-display">
            Every character, most useful first
          </h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            {numberFormat.format(stats.characters)} characters with a recorded
            meaning, ordered by the frequency of the words that use them. A
            character is not a picture to memorise: it is a meaning part plus,
            usually, a sound part. Open one to see both, and to see how far you
            can trust the sound.
          </p>
        </header>

        <CharacterBrowser
          initial={{ total, rows }}
          radicalCount={radicals.length}
        />

        <section aria-labelledby="filters-heading" className="mt-8">
          <h2 id="filters-heading" className="sr-only">
            Filters
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Band
            </span>
            <Link
              href={buildHref({ band: undefined as unknown as HskBand })}
              aria-current={band === undefined ? "page" : undefined}
              className={
                band === undefined
                  ? "rounded-chip border border-primary bg-primary px-2.5 py-1 text-sm font-medium text-primary-foreground"
                  : "rounded-chip border border-border bg-card px-2.5 py-1 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground"
              }
            >
              All
            </Link>
            {BANDS.map((entry) => (
              <Link
                key={entry}
                href={buildHref({ band: entry })}
                aria-current={band === entry ? "page" : undefined}
                className={
                  band === entry
                    ? "rounded-chip border border-primary bg-primary px-2.5 py-1 text-sm font-medium text-primary-foreground"
                    : "rounded-chip border border-border bg-card px-2.5 py-1 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground"
                }
              >
                {BAND_LABELS[entry]}
              </Link>
            ))}
            {radical ? (
              <Link
                href={buildHref({ radical: "" })}
                className="rounded-chip border border-border bg-card px-2.5 py-1 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                Clear radical {radical}
              </Link>
            ) : null}
          </div>

          <details className="mt-4 rounded-chip border border-border bg-card">
            <summary className="cursor-pointer select-none px-4 py-3 text-sm font-medium">
              Browse by radical ({radicals.length})
            </summary>
            <ul className="flex flex-wrap gap-1.5 border-t border-border p-4">
              {radicals.map((entry) => (
                <li key={entry.radical}>
                  <Link
                    href={buildHref({ radical: entry.radical })}
                    aria-current={radical === entry.radical ? "page" : undefined}
                    className={
                      radical === entry.radical
                        ? "inline-flex items-baseline gap-1 rounded-chip border border-primary bg-primary px-2 py-1 text-primary-foreground"
                        : "inline-flex items-baseline gap-1 rounded-chip border border-border px-2 py-1 hover:bg-secondary"
                    }
                  >
                    <span lang="zh-CN" className="text-base">
                      {entry.radical}
                    </span>
                    <span className="text-[11px] tabular-nums opacity-70">
                      {entry.count}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </details>
        </section>

        <section aria-labelledby="list-heading" className="mt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="list-heading" className="text-lg font-semibold">
              {radical ? `Characters with radical ${radical}` : "By frequency"}
            </h2>
            <p className="text-sm text-muted-foreground tabular-nums">
              {numberFormat.format(total)} characters · page {page} of {pages}
            </p>
          </div>

          {rows.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">
              No characters match these filters.
            </p>
          ) : (
            <ul className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
              {rows.map((row) => (
                <li key={row.hanzi}>
                  <Link
                    href={`/characters/${encodeURIComponent(row.hanzi)}`}
                    className="flex h-full flex-col items-center rounded-chip border border-border bg-card px-2 py-3 text-center transition-colors hover:border-primary/60 hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  >
                    <span lang="zh-CN" className="text-3xl font-semibold leading-none">
                      {row.hanzi}
                    </span>
                    <span className="mt-1.5 text-xs text-muted-foreground">
                      {row.pinyin ?? "—"}
                    </span>
                    <span className="mt-1 line-clamp-2 text-[11px] leading-tight text-muted-foreground">
                      {row.gloss.split(";")[0] || "—"}
                    </span>
                    <span className="mt-1.5 text-[10px] tabular-nums text-muted-foreground/70">
                      {row.strokes ? `${row.strokes}画` : ""}
                      {row.band ? ` · HSK ${row.band === 7 ? "7-9" : row.band}` : ""}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          {pages > 1 ? (
            <nav aria-label="Pages" className="mt-6 flex flex-wrap items-center gap-2">
              {page > 1 ? (
                <Link
                  href={buildHref({ page: page - 1 })}
                  className="rounded-chip border border-border px-3 py-1.5 text-sm hover:bg-secondary"
                >
                  Previous
                </Link>
              ) : null}
              <span className="text-sm text-muted-foreground tabular-nums">
                {page} / {pages}
              </span>
              {page < pages ? (
                <Link
                  href={buildHref({ page: page + 1 })}
                  className="rounded-chip border border-border px-3 py-1.5 text-sm hover:bg-secondary"
                >
                  Next
                </Link>
              ) : null}
            </nav>
          ) : null}
        </section>
      </div>
    </main>
  );
}
