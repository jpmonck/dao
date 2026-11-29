"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

interface GrammarHit {
  id: string;
  title: string;
  titleEnglish: string | null;
  pattern: string | null;
  band: number;
  category: string;
  example: string;
}

const DEBOUNCE_MS = 180;

/**
 * Search crosses every band, like the vocabulary search. Grammar points are
 * small, so matching the Chinese title, English title, pattern and category
 * gives a useful hit list without a separate index.
 */
export function GrammarSearch() {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<GrammarHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const requestId = useRef(0);

  useEffect(() => {
    const q = query.trim();
    if (q.length === 0) {
      setHits(null);
      setBusy(false);
      return;
    }

    setBusy(true);
    const id = ++requestId.current;
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/hsk/grammar-search?q=${encodeURIComponent(q)}&limit=30`,
        );
        if (!response.ok) throw new Error(`search failed: ${response.status}`);
        const payload = (await response.json()) as { results?: GrammarHit[] };
        if (requestId.current === id) setHits(payload.results ?? []);
      } catch {
        if (requestId.current === id) setHits([]);
      } finally {
        if (requestId.current === id) setBusy(false);
      }
    }, DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
  }, [query]);

  return (
    <section aria-labelledby="grammar-search-heading" className="mt-6">
      <h2 id="grammar-search-heading" className="sr-only">
        Search all grammar points
      </h2>
      <label htmlFor="grammar-search" className="text-sm font-medium">
        Search all 593 grammar points
      </label>
      <input
        id="grammar-search"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Particle, pattern, or English — 把, 比, result complement"
        autoComplete="off"
        className="mt-1 w-full rounded-chip border border-border bg-background px-3 py-2 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />

      <div aria-live="polite" className="mt-2 min-h-6 text-sm text-muted-foreground">
        {busy
          ? "Searching…"
          : hits === null
            ? "Search looks through every band, including the official pattern text."
            : hits.length === 0
              ? "No matches. Try the Chinese title, an English term, or a pattern such as 把 + object."
              : `${hits.length} ${hits.length === 1 ? "match" : "matches"}.`}
      </div>

      {hits && hits.length > 0 ? (
        <ul className="mt-2 divide-y divide-border rounded-chip border border-border">
          {hits.map((hit) => (
            <li key={hit.id}>
              <Link
                href={`/grammar/${hit.id}`}
                className="block px-3 py-2 hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="flex flex-wrap items-baseline gap-2">
                    <span lang="zh-CN" className="text-base font-medium">
                      {hit.title}
                    </span>
                    {hit.titleEnglish ? (
                      <span className="text-sm text-muted-foreground">{hit.titleEnglish}</span>
                    ) : null}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    HSK {hit.band} · {hit.category}
                  </span>
                </span>
                {hit.pattern ? (
                  <span className="mt-1 block text-sm text-muted-foreground">{hit.pattern}</span>
                ) : null}
                {hit.example ? (
                  <span lang="zh-CN" className="mt-1 block text-sm">
                    {hit.example}
                  </span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
