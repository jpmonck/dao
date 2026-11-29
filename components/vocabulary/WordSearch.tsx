"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

interface WordHit {
  id: string;
  hanzi: string;
  pinyin: string;
  band: number;
  gloss: string;
  unitId: string;
}

const MIN_QUERY = 1;
const DEBOUNCE_MS = 180;

/**
 * Search runs across the whole spine, not just the visible band. The API is a
 * linear scan over pipelined content, so a short debounce is enough to keep it
 * quiet without feeling laggy.
 */
export function WordSearch() {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<WordHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const requestId = useRef(0);

  useEffect(() => {
    const q = query.trim();
    if (q.length < MIN_QUERY) {
      setHits(null);
      setBusy(false);
      return;
    }

    setBusy(true);
    const id = ++requestId.current;
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/hsk/search?q=${encodeURIComponent(q)}&limit=30`);
        if (!response.ok) throw new Error(`search failed: ${response.status}`);
        const payload = (await response.json()) as { results?: WordHit[] };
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
    <section aria-labelledby="word-search-heading" className="mt-6">
      <h2 id="word-search-heading" className="sr-only">
        Search all words
      </h2>
      <label htmlFor="word-search" className="text-sm font-medium">
        Search all 10,940 words
      </label>
      <input
        id="word-search"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Hanzi, pinyin, or English — 你好, nihao, hello"
        autoComplete="off"
        className="mt-1 w-full rounded-chip border border-border bg-background px-3 py-2 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />

      <div aria-live="polite" className="mt-2 min-h-6 text-sm text-muted-foreground">
        {busy
          ? "Searching…"
          : hits === null
            ? "Search ignores the band tabs and looks through the whole spine."
            : hits.length === 0
              ? "No matches. Try the hanzi, the pinyin without tone marks, or an English word."
              : `${hits.length} ${hits.length === 1 ? "match" : "matches"}.`}
      </div>

      {hits && hits.length > 0 ? (
        <ul className="mt-2 divide-y divide-border rounded-chip border border-border">
          {hits.map((hit) => (
            <li key={hit.id}>
              <Link
                href={`/vocabulary/${hit.id}`}
                className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-3 py-2 hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="flex items-baseline gap-3">
                  <span lang="zh-CN" className="text-lg font-medium">
                    {hit.hanzi}
                  </span>
                  <span className="text-sm text-muted-foreground">{hit.pinyin}</span>
                  <span className="text-sm">{hit.gloss}</span>
                </span>
                <span className="text-xs text-muted-foreground">HSK {hit.band}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
