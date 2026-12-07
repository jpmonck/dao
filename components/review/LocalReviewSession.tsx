"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { SpeakButton } from "@/components/vocabulary/SpeakButton";
import { recordPracticeAttempt } from "@/lib/drills/local-log";
import { readStoredPlacement } from "@/lib/placement/local";
import {
  clearLocalReviewCards,
  dueLocalReviewCards,
  formatInterval,
  gradeLocalReviewCard,
  nextLocalReviewDue,
  readLocalReviewCards,
  seedLocalReviewCards,
  writeLocalReviewCards,
  type LocalReviewCard,
  type ReviewWordSeed,
} from "@/lib/review/local";
import { nextInterval, type Rating } from "@/lib/spaced-repetition/fsrs";

const SEED_BATCH = 20;
const RATINGS: Array<{ rating: Rating; label: string }> = [
  { rating: 1, label: "Again" },
  { rating: 2, label: "Hard" },
  { rating: 3, label: "Good" },
  { rating: 4, label: "Easy" },
];

interface ApiWord {
  id: string;
  hanzi: string;
  pinyin: string;
  band: number;
  gloss: string;
  unitId: string;
  audioUrl?: string | null;
}

function dueLabel(date: Date | null): string {
  if (!date) return "no cards yet";
  const diff = date.getTime() - Date.now();
  if (diff <= 0) return "now";
  const days = diff / (24 * 60 * 60 * 1000);
  return `in ${formatInterval(days)}`;
}

/**
 * Browser-only FSRS review. Cards never leave this device. New cards are added
 * only when the learner asks for them, from their placed band; completed units
 * and readings seed their own words.
 */
export function LocalReviewSession() {
  const [cards, setCards] = useState<LocalReviewCard[] | null>(null);
  const [queue, setQueue] = useState<string[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [reviewed, setReviewed] = useState(0);
  const [band, setBand] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /*
   * Keyboard focus has to follow the card, because both of the controls a
   * learner presses disappear after they press them: "Show answer" is replaced
   * by the answer, and the rating buttons are disabled once the next card is
   * up. Without these, focus fell back to <body> and the next card started
   * behind a dozen navigation tabs — the whole point of Space/1-4 is that the
   * learner never leaves the card.
   */
  const showRef = useRef<HTMLButtonElement | null>(null);
  const firstRatingRef = useRef<HTMLButtonElement | null>(null);
  const doneRef = useRef<HTMLHeadingElement | null>(null);
  const wasRevealed = useRef(false);

  useEffect(() => {
    if (revealed) {
      firstRatingRef.current?.focus({ preventScroll: true });
    } else if (wasRevealed.current) {
      showRef.current?.focus({ preventScroll: true });
    }
    wasRevealed.current = revealed;
  }, [revealed]);

  const start = useCallback((nextCards: LocalReviewCard[]) => {
    setCards(nextCards);
    setQueue(dueLocalReviewCards(nextCards).map((card) => card.wordId));
    setRevealed(false);
  }, []);

  const seed = useCallback(
    async (existing: LocalReviewCard[], placedBand: number) => {
      setBusy(true);
      setError(null);
      try {
        const offset = existing.filter((card) => card.band === placedBand).length;
        const response = await fetch(
          `/api/hsk/words?band=${placedBand}&limit=${SEED_BATCH}&offset=${offset}`,
        );
        if (!response.ok) throw new Error(`word list failed: ${response.status}`);
        const payload = (await response.json()) as { words?: ApiWord[] };
        const words: ReviewWordSeed[] = (payload.words ?? []).map((word) => ({
          id: word.id,
          hanzi: word.hanzi,
          pinyin: word.pinyin,
          gloss: word.gloss,
          band: word.band,
          unitId: word.unitId,
          audioUrl: word.audioUrl ?? undefined,
        }));
        const nextCards = seedLocalReviewCards(words, existing);
        writeLocalReviewCards(nextCards);
        start(nextCards);
      } catch {
        setError("Could not load words for this browser's review queue.");
      } finally {
        setBusy(false);
      }
    },
    [start],
  );

  useEffect(() => {
    const placedBand = readStoredPlacement()?.band ?? 1;
    setBand(placedBand);
    // An empty queue is a real state, not a prompt to invent cards: a new
    // learner has not met these words yet. Show the empty state and let them
    // add new words deliberately, or let a completed unit seed its own.
    start(readLocalReviewCards());
  }, [start]);

  const current = useMemo(
    () => (cards ? cards.find((card) => card.wordId === queue[0]) ?? null : null),
    [cards, queue],
  );
  const previews = useMemo(
    () => (current ? nextInterval(current.card, new Date()) : null),
    [current],
  );

  /* The session is over: put focus on the heading that says so. */
  useEffect(() => {
    if (!current && reviewed > 0) doneRef.current?.focus({ preventScroll: true });
  }, [current, reviewed]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (!current) return;
      if (!revealed) {
        if (event.code === "Space" || event.key === "Enter") {
          event.preventDefault();
          setRevealed(true);
        }
        return;
      }
      const rating = Number(event.key);
      if (rating >= 1 && rating <= 4) {
        event.preventDefault();
        grade(rating as Rating);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function grade(rating: Rating) {
    if (!current || !cards) return;
    recordPracticeAttempt({
      at: new Date().toISOString(),
      kind: "review",
      band: current.band,
      // Again is a miss; the other three ratings are successful recalls.
      correct: rating > 1,
    });
    const updated = gradeLocalReviewCard(cards, current.wordId, rating, new Date());
    writeLocalReviewCards(updated);
    setCards(updated);
    setQueue((previous) => {
      const rest = previous.slice(1);
      // "Again" returns at the end of this session; the FSRS due date is
      // minutes away and the learner should see it before leaving.
      return rating === 1 ? [...rest, current.wordId] : rest;
    });
    setRevealed(false);
    setReviewed((count) => count + 1);
  }

  if (!cards) {
    return (
      <p className="text-sm text-muted-foreground">Opening this browser&apos;s review queue…</p>
    );
  }

  if (error) {
    return (
      <div className="rounded-panel border border-border p-5 text-sm">
        <p>{error}</p>
        <button
          type="button"
          onClick={() => void seed(cards, band)}
          className="mt-3 rounded-chip border border-border px-3 py-1.5 font-medium"
        >
          Try again
        </button>
      </div>
    );
  }

  if (!current) {
    const next = nextLocalReviewDue(cards);
    const emptyQueue = cards.length === 0;
    const reviewedNote =
      reviewed > 0
        ? `${reviewed} ${reviewed === 1 ? "card" : "cards"} reviewed in this browser. `
        : "";
    return (
      <div className="space-y-5">
        <div className="rounded-panel border border-border bg-card p-5">
          <h2 ref={doneRef} tabIndex={-1} className="text-base font-semibold outline-none">
            {reviewed > 0
              ? "Done for today"
              : emptyQueue
                ? "No cards yet"
                : "Nothing due right now"}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            {emptyQueue
              ? "The queue is empty. Finish a unit, add words from a reading, or add 20 new words now. Everything stays in this browser."
              : `${reviewedNote}Next due ${dueLabel(next)}. This schedule lives only in this browser.`}
          </p>
          <div className="mt-4 flex flex-wrap gap-2 text-sm">
            <button
              type="button"
              disabled={busy}
              onClick={() => void seed(cards, band)}
              className="rounded-chip bg-primary px-3 py-1.5 font-medium text-primary-foreground disabled:opacity-60"
            >
              {busy ? "Loading…" : `Add ${SEED_BATCH} new words`}
            </button>
            <Link href="/drills" className="rounded-chip border border-border px-3 py-1.5 font-medium">
              Drill instead
            </Link>
            <Link href="/plan" className="rounded-chip border border-border px-3 py-1.5 font-medium">
              Today&apos;s plan
            </Link>
          </div>
        </div>

        <details className="text-sm text-muted-foreground">
          <summary className="cursor-pointer select-none py-1">Forget this browser&apos;s review cards</summary>
          <p className="mt-2">Placement and drill evidence are not deleted.</p>
          <button
            type="button"
            onClick={() => {
              clearLocalReviewCards();
              setCards([]);
              setQueue([]);
              setReviewed(0);
            }}
            className="mt-2 rounded-chip border border-border px-3 py-1.5 font-medium text-foreground hover:bg-secondary"
          >
            Delete review cards
          </button>
        </details>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm text-muted-foreground">
        <p>
          HSK {current.band} · {queue.length} {queue.length === 1 ? "card" : "cards"} in this session
        </p>
        <p className="tabular-nums">{reviewed} reviewed</p>
      </div>

      <article className="mt-3 rounded-panel border border-border bg-card p-6 text-center">
        <p lang="zh-CN" className="text-6xl font-semibold tracking-tight">
          {current.hanzi}
        </p>
        <div className="mt-3 flex justify-center">
          <SpeakButton
            text={current.hanzi}
            src={current.audioUrl}
            label={`Hear ${current.hanzi}`}
          />
        </div>

        {revealed ? (
          <div aria-live="polite" className="mt-4 space-y-1">
            <p className="text-lg text-muted-foreground">{current.pinyin}</p>
            <p className="text-base">{current.gloss || "No English gloss recorded."}</p>
          </div>
        ) : (
          <button
            type="button"
            ref={showRef}
            onClick={() => setRevealed(true)}
            className="mt-5 rounded-chip bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
          >
            Show answer
          </button>
        )}
      </article>

      {revealed ? (
        <fieldset className="mt-4">
          <legend className="sr-only">How well did you know this word?</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {RATINGS.map(({ rating, label }) => (
              <button
                key={rating}
                type="button"
                ref={rating === 1 ? firstRatingRef : undefined}
                onClick={() => grade(rating)}
                className="rounded-chip border border-border px-3 py-2 text-sm font-medium hover:bg-secondary"
              >
                <span className="block">{label}</span>
                <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                  {previews ? formatInterval(previews[rating].intervalDays) : ""}
                </span>
              </button>
            ))}
          </div>
        </fieldset>
      ) : null}

      <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
        {revealed ? "Press 1–4 to rate. " : "Press Space to reveal. "}
        Rating a card decides when it comes back, and that schedule is kept in
        this browser. Sign in if you want the queue to follow you to another
        device.
      </p>
    </div>
  );
}