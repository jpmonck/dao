"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

import type { CharacterCue } from "@/lib/content/load";
import { describeFailure } from "@/lib/net/transport";

/**
 * The count is English copy and is rendered on the server and then hydrated in
 * the learner's browser. `toLocaleString()` with no locale would read Node's
 * default on one side and the browser's on the other, so `10,785` would become
 * `10.785` for a German locale and fail hydration. Pin the locale: this is one
 * English number, not a claim about the learner's language.
 */
const numberFormat = new Intl.NumberFormat("en-US");

export interface BrowserRow {
  hanzi: string;
  pinyin: string | null;
  strokes: number | null;
  radical: string | null;
  frequencyRank: number | null;
  wordCount: number;
  band: number | null;
  gloss: string;
  cue: CharacterCue | null;
}

interface Hit {
  hanzi: string;
  pinyin: string | null;
  gloss: string;
  band: number | null;
  radical: string | null;
  frequencyRank: number | null;
  cue: CharacterCue | null;
}

const CUE_LABEL: Record<CharacterCue, string> = {
  exact: "sound and tone",
  syllable: "sound, tone differs",
  initial: "first sound only",
  final: "rhyme only",
  none: "no sound clue",
};

/**
 * Search runs against `/api/characters`, which queries the same frequency-sorted
 * index the server pages use. Typing a single character jumps straight to its
 * page, because that is what people actually do with a dictionary.
 */
export function CharacterBrowser({
  initial,
  radicalCount,
}: {
  initial: { total: number; rows: BrowserRow[] };
  radicalCount: number;
}) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const requestId = useRef(0);

  const trimmed = query.trim();

  const single = useMemo(() => {
    const chars = [...trimmed];
    return chars.length === 1 && /\p{Script=Han}/u.test(chars[0]) ? chars[0] : null;
  }, [trimmed]);

  useEffect(() => {
    if (trimmed.length === 0) {
      setHits(null);
      setBusy(false);
      setError(null);
      return;
    }
    setBusy(true);
    setError(null);
    const id = ++requestId.current;
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/characters?q=${encodeURIComponent(trimmed)}&limit=48`,
        );
        if (!response.ok) throw new Error(`Search failed (HTTP ${response.status}).`);
        const payload = (await response.json()) as { results?: Hit[] };
        if (requestId.current === id) {
          setHits(payload.results ?? []);
          setError(null);
        }
      } catch (caught) {
        if (requestId.current === id) {
          setHits([]);
          setError(describeFailure("character-search", caught));
        }
      } finally {
        if (requestId.current === id) setBusy(false);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [trimmed, retryToken]);

  return (
    <div className="mt-6">
      <label htmlFor="character-search" className="text-sm font-medium">
        Find a character
      </label>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          id="character-search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Character, pinyin, radical or meaning"
          autoComplete="off"
          spellCheck={false}
          className="w-full max-w-md rounded-chip border border-border bg-card px-3 py-2 text-base outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        />
        {busy ? (
          <span role="status" className="text-xs text-muted-foreground">
            Searching…
          </span>
        ) : null}
        {single ? (
          <Link
            href={`/characters/${encodeURIComponent(single)}`}
            className="rounded-chip bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            Open {single}
          </Link>
        ) : null}
      </div>
      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
        Searches {numberFormat.format(initial.total)} characters across{" "}
        {radicalCount} radicals. Pinyin works without tone marks.
      </p>

      {error ? (
        <div
          role="alert"
          className="mt-3 flex flex-wrap items-center gap-2 text-sm text-destructive"
        >
          <p>{error}</p>
          <button
            type="button"
            onClick={() => setRetryToken((value) => value + 1)}
            className="rounded-chip border border-border bg-card px-2 py-1 text-xs font-medium text-foreground hover:bg-secondary"
          >
            Try again
          </button>
        </div>
      ) : null}

      {hits && !error ? (
        hits.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">
            Nothing matched “{trimmed}”.
          </p>
        ) : (
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            {hits.map((hit) => (
              <li key={hit.hanzi}>
                <Link
                  href={`/characters/${encodeURIComponent(hit.hanzi)}`}
                  className="flex items-start gap-3 rounded-chip border border-border bg-card p-3 transition-colors hover:border-primary/60 hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  <span lang="zh-CN" className="text-3xl font-semibold leading-none">
                    {hit.hanzi}
                  </span>
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-baseline gap-2">
                      <span className="text-sm font-medium">{hit.pinyin ?? "—"}</span>
                      {hit.cue ? (
                        <span className="rounded-chip border border-border px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">
                          {CUE_LABEL[hit.cue]}
                        </span>
                      ) : null}
                    </span>
                    <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">
                      {hit.gloss || "No gloss recorded"}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )
      ) : null}
    </div>
  );
}
