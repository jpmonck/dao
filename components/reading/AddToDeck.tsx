'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

import {
  readLocalReviewCards,
  seedLocalReviewCards,
  writeLocalReviewCards,
} from '@/lib/review/local';
import type { GlossaryEntry } from '@/lib/reading/shared';

/**
 * Turning what you could not read into what you will review.
 *
 * A graded reader that only tells you a text is 96% readable leaves the 4% to
 * rot. This takes the exact words the reader flagged and puts them in the same
 * local review deck the rest of the app uses, so the next pass over the same
 * text is easier. It is the whole point of reading at a level: the unknowns are
 * few enough to be worth keeping.
 *
 * The deck is the browser's, so this works without an account and without a
 * round trip.
 */
export function AddToDeck({ entries }: { entries: GlossaryEntry[] }) {
  const addable = entries.filter((entry) => entry.wordId);
  const [state, setState] = useState<'idle' | 'added' | 'already' | 'failed'>('idle');
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  if (addable.length === 0) return null;

  if (!mounted) {
    return (
      <p className="text-xs text-muted-foreground">
        {addable.length} of these are in the syllabus and can go into your review deck.
      </p>
    );
  }

  function add() {
    const existing = readLocalReviewCards();
    const have = new Set(existing.map((card) => card.wordId));
    const fresh = addable.filter((entry) => !have.has(entry.wordId!));
    if (fresh.length === 0) {
      setState('already');
      return;
    }
    // Seeding is the same call the lesson flow uses, so a word read here is
    // indistinguishable from one met in a unit: one deck, one schedule.
    const next = seedLocalReviewCards(
      fresh.map((entry) => ({
        id: entry.wordId!,
        hanzi: entry.text,
        pinyin: entry.pinyin ?? '',
        gloss: entry.gloss ?? '',
        band: entry.band ?? 1,
        unitId: entry.unitId ?? '',
      })),
      existing,
    );
    // The button may only say "added" when the deck actually holds them.
    setState(writeLocalReviewCards(next) ? 'added' : 'failed');
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        onClick={add}
        className="rounded-chip border border-border px-2.5 py-1 text-xs font-medium hover:bg-muted"
      >
        {state === 'added'
          ? `Added to your deck`
          : state === 'already'
            ? 'Already in your deck'
            : state === 'failed'
              ? 'Not saved in this browser'
              : `Add ${addable.length} to my review deck`}
      </button>
      {state === 'failed' && (
        <span role="alert" className="text-xs text-danger">
          This browser refused to store the cards, so nothing was added.
        </span>
      )}
      {state === 'added' && (
        <Link href="/review" className="text-xs underline underline-offset-4 hover:text-foreground">
          Review them now
        </Link>
      )}
      <span className="text-xs text-muted-foreground">
        Stored in this browser, no account needed.
      </span>
    </div>
  );
}