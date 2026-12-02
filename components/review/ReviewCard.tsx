"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { analyzeSyllable, splitSyllables } from "@/lib/content/pinyin";
import type { ReviewItem } from "@/lib/review/session";

export interface ReviewCardProps {
  item: ReviewItem;
  revealed: boolean;
  onReveal: () => void;
}

function toneLabel(tone: number): string {
  return tone === 0 ? "neutral tone" : `tone ${tone}`;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

/**
 * The prompt side of a review card: hanzi only until the learner reveals the
 * answer. Pinyin is intentionally absent from the DOM before the reveal so a
 * screen reader cannot leak it either.
 */
export function ReviewCard({ item, revealed, onReveal }: ReviewCardProps) {
  /*
   * The reveal button is destroyed by the reveal it triggers, and the rating
   * buttons are disabled again on the next card, so focus would otherwise land
   * on <body> at both transitions. `RatingBar` takes focus when it becomes
   * interactive; this half returns it to the new card's reveal button.
   */
  const revealRef = useRef<HTMLButtonElement | null>(null);
  const lastItemId = useRef(item.id);

  useEffect(() => {
    if (revealed || lastItemId.current === item.id) return;
    lastItemId.current = item.id;
    revealRef.current?.focus({ preventScroll: true });
  }, [item.id, revealed]);

  useEffect(() => {
    if (revealed) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== " " && event.key !== "Spacebar") return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      event.preventDefault();
      onReveal();
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [revealed, onReveal]);

  const syllables = splitSyllables(item.pinyin).map(analyzeSyllable);
  const kindLabel = item.kind === "character" ? "Character" : "Word";

  return (
    <Card role="group" aria-labelledby="review-prompt-hanzi">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            HSK {item.band} · {kindLabel}
          </p>
          <p className="text-xs text-muted-foreground">
            {revealed ? "Answer shown" : "Answer hidden"}
          </p>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="flex min-h-36 items-center justify-center rounded-chip border border-border bg-secondary/40 px-4 py-8">
          <p
            id="review-prompt-hanzi"
            lang="zh-CN"
            className="text-center text-5xl font-medium leading-none tracking-wide sm:text-6xl"
          >
            {item.hanzi}
          </p>
        </div>

        <p aria-live="polite" className="sr-only">
          {revealed ? "Answer shown." : ""}
        </p>

        {revealed ? (
          <div className="space-y-4">
            <div className="space-y-1">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Pinyin
              </h2>
              <p className="text-2xl font-medium leading-snug">{item.pinyin}</p>
            </div>

            <div className="space-y-1">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Meaning
              </h2>
              <p className="text-base leading-relaxed">
                {item.gloss || "No gloss available"}
              </p>
            </div>

            {syllables.length > 0 ? (
              <div className="space-y-1">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Tones
                </h2>
                <ul className="flex flex-wrap gap-2">
                  {syllables.map((syllable, index) => (
                    <li
                      key={`${syllable.marked}-${index}`}
                      className="rounded-chip border border-border px-2 py-1 text-xs"
                    >
                      <span className="font-medium">{syllable.marked}</span>{" "}
                      <span className="text-muted-foreground">
                        {toneLabel(syllable.tone)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {item.unitId ? (
              <p>
                <Link
                  href={`/hsk/unit/${item.unitId}`}
                  className="rounded-chip text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  Open unit
                </Link>
              </p>
            ) : null}
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm leading-relaxed text-muted-foreground">
              Say the meaning and the pronunciation, then show the answer. Press
              Space to reveal it.
            </p>
            <Button
              type="button"
              ref={revealRef}
              onClick={onReveal}
              aria-keyshortcuts="Space"
              className="w-full sm:w-auto"
            >
              Show answer
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
