"use client";

import { useCallback, useMemo, useRef, useState } from "react";

import { RatingBar } from "@/components/review/RatingBar";
import { ReviewCard } from "@/components/review/ReviewCard";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { reviewItemToCard, type ReviewItem } from "@/lib/review/session";
import type { Rating } from "@/lib/spaced-repetition";

export interface ReviewSessionProps {
  initialQueue: ReviewItem[];
}

interface AnswerRecord {
  key: string;
  rating: Rating;
  at: number;
}

const RATING_ORDER: readonly Rating[] = [1, 2, 3, 4];
const RATING_LABELS: Record<Rating, string> = {
  1: "Again",
  2: "Hard",
  3: "Good",
  4: "Easy",
};

function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return minutes === 0 ? `${rest} s` : `${minutes} min ${rest} s`;
}

/**
 * Walks the queue one card at a time. Answers advance optimistically and roll
 * back to the same card when the API call fails, so the session can always be
 * finished without losing the schedule.
 */
export function ReviewSession({ initialQueue }: ReviewSessionProps) {
  const total = initialQueue.length;
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [answers, setAnswers] = useState<AnswerRecord[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [finishedAt, setFinishedAt] = useState<number | null>(null);
  const startedAt = useRef(Date.now());
  const submitLock = useRef(false);

  const item = index < total ? initialQueue[index] : null;
  const card = useMemo(() => (item ? reviewItemToCard(item) : null), [item]);

  const handleReveal = useCallback(() => {
    setRevealed(true);
  }, []);

  const handleRate = useCallback(
    async (rating: Rating) => {
      if (!item || !revealed || pending || submitLock.current) return;
      submitLock.current = true;

      const snapshotIndex = index;
      const answeredAt = Date.now();
      const key = `${item.id}:${answeredAt}`;

      setPending(true);
      setError(null);
      setAnswers((previous) => [...previous, { key, rating, at: answeredAt }]);
      setIndex(index + 1);
      setRevealed(false);
      if (index + 1 >= total) setFinishedAt(answeredAt);

      try {
        const response = await fetch("/api/review/answer", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            itemKind: item.kind,
            itemId: item.id,
            rating,
          }),
        });

        if (!response.ok) {
          throw new Error("The server did not accept this answer.");
        }
      } catch {
        setAnswers((previous) =>
          previous.filter((answer) => answer.key !== key),
        );
        setIndex(snapshotIndex);
        setRevealed(true);
        setFinishedAt(null);
        setError(
          "That answer was not saved, so the card moved back here. Rate it again to keep the schedule accurate.",
        );
      } finally {
        submitLock.current = false;
        setPending(false);
      }
    },
    [index, item, pending, revealed, total],
  );

  if (total === 0) {
    return (
      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold">Review queue</h2>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm leading-relaxed text-muted-foreground">
            Nothing due. The scheduler will bring items back when they are about
            to be forgotten.
          </p>
          <Button asChild variant="outline">
            <a href="/hsk">Browse the HSK spine</a>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!item || !card) {
    const counts: Record<Rating, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
    for (const answer of answers) counts[answer.rating] += 1;
    const reviewed = answers.length;
    const recalled = reviewed - counts[1];
    const recallRate =
      reviewed === 0 ? 0 : Math.round((recalled / reviewed) * 100);
    const durationMs = (finishedAt ?? Date.now()) - startedAt.current;

    return (
      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold">Session complete</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {reviewed === 1
              ? "You reviewed 1 card."
              : `You reviewed ${reviewed} cards.`}
          </p>
        </CardHeader>
        <CardContent className="space-y-5">
          <dl className="grid grid-cols-2 gap-3">
            <div className="rounded-md border border-border p-3">
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Cards reviewed
              </dt>
              <dd className="mt-1 text-2xl font-medium tabular-nums">
                {reviewed}
              </dd>
            </div>
            <div className="rounded-md border border-border p-3">
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Time
              </dt>
              <dd className="mt-1 text-2xl font-medium tabular-nums">
                {formatDuration(durationMs)}
              </dd>
            </div>
            <div className="rounded-md border border-border p-3">
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Recall rate
              </dt>
              <dd className="mt-1 text-2xl font-medium tabular-nums">
                {recallRate}%
              </dd>
            </div>
            <div className="rounded-md border border-border p-3">
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Not recalled
              </dt>
              <dd className="mt-1 text-2xl font-medium tabular-nums">
                {counts[1]}
              </dd>
            </div>
          </dl>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Answers by rating
            </h3>
            <ul className="mt-2 divide-y divide-border rounded-md border border-border">
              {RATING_ORDER.map((rating) => {
                const count = counts[rating];
                const share =
                  reviewed === 0 ? 0 : Math.round((count / reviewed) * 100);
                return (
                  <li
                    key={rating}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
                  >
                    <span>{RATING_LABELS[rating]}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {count} · {share}%
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>

          {pending ? (
            <p className="text-xs text-muted-foreground">Saving the last answer.</p>
          ) : null}

          <div className="flex flex-wrap gap-2">
            <Button asChild>
              <a href="/review">Check for more</a>
            </Button>
            <Button asChild variant="outline">
              <a href="/dashboard">Back to dashboard</a>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          <span className="tabular-nums">
            Card {Math.min(index + 1, total)} of {total}
          </span>
          <span className="tabular-nums">
            {answers.length} of {total} answered
          </span>
        </div>
        <div
          role="progressbar"
          aria-label="Review progress"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={answers.length}
          className="h-1.5 w-full overflow-hidden rounded-full bg-secondary"
        >
          <div
            className="h-full bg-primary transition-[width] duration-300"
            style={{ width: `${(answers.length / total) * 100}%` }}
          />
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </div>
      ) : null}

      <ReviewCard item={item} revealed={revealed} onReveal={handleReveal} />

      <RatingBar
        card={card}
        enabled={revealed}
        busy={pending}
        onRate={handleRate}
      />
    </div>
  );
}
