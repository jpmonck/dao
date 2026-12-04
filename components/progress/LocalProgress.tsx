"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { AtlasStanding } from "@/components/progress/AtlasStanding";
import { PaceAgainstNinetyDays } from "@/components/progress/PaceAgainstNinetyDays";
import {
  clearPracticeLog,
  readPracticeLog,
  toneAccuracy,
  weakTones,
  type PracticeAttempt,
  type PracticeKind,
} from "@/lib/drills/local-log";
import { toneName } from "@/lib/drills/minimal-pairs";
import { readCompletedUnits } from "@/lib/hsk/local-progress";
import { readStoredPlacement, type StoredPlacement } from "@/lib/placement/local";
import {
  dueLocalReviewCards,
  nextLocalReviewDue,
  readLocalReviewCards,
  type LocalReviewCard,
} from "@/lib/review/local";
import { bandLabel } from "@/lib/placement/test";
import { displaySerif } from "@/lib/fonts/display";

const KIND_LABEL: Record<PracticeKind, string> = {
  tone: "Tone",
  grammar: "Sentence",
  listening: "Listening",
  review: "Review",
  speaking: "Speaking",
  dictation: "Dictation",
  script: "Characters",
  vocab: "Vocabulary",
  reading: "Reading",
};

/** Long enough for a break, short enough to read at a glance. */
function shortTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function percent(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

function dueLabel(date: Date | null): string {
  if (!date) return "—";
  const days = (date.getTime() - Date.now()) / (24 * 60 * 60 * 1000);
  if (days <= 0) return "now";
  return days < 1 ? `${Math.max(1, Math.round(days * 24))} hr` : `${Math.round(days)} days`;
}

function duePhrase(date: Date | null): string {
  const label = dueLabel(date);
  return label === "now" || label === "—" ? label : `in ${label}`;
}

/**
 * Account-free progress. Everything here is evidence the learner produced in
 * this browser; nothing is inferred, synced, or padded with a fake streak.
 */
export function LocalProgress({ unitsTotal }: { unitsTotal: number }) {
  const [log, setLog] = useState<PracticeAttempt[] | null>(null);
  const [placement, setPlacement] = useState<StoredPlacement | null>(null);
  const [reviewCards, setReviewCards] = useState<LocalReviewCard[]>([]);
  const [completedUnits, setCompletedUnits] = useState<string[]>([]);

  useEffect(() => {
    setLog(readPracticeLog());
    setPlacement(readStoredPlacement());
    setReviewCards(readLocalReviewCards());
    setCompletedUnits(readCompletedUnits());
  }, []);

  if (log === null) {
    return (
      <div className={`min-h-surface bg-background text-foreground ${displaySerif.variable}`}>
        <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
          <header className="max-w-2xl space-y-2">
            <h1 className="font-display text-display">Your progress</h1>
            <p className="text-base leading-relaxed text-muted-foreground">
              Reading this browser&apos;s practice log…
            </p>
          </header>
        </div>
      </div>
    );
  }

  const correct = log.filter((attempt) => attempt.correct).length;
  const activeDays = new Set(log.map((attempt) => attempt.at.slice(0, 10))).size;
  const tones = toneAccuracy(log).filter((row) => row.attempts > 0);
  const weak = weakTones(log, 1)[0];
  const byKind = (Object.keys(KIND_LABEL) as PracticeKind[])
    .map((kind) => {
      const rows = log.filter((attempt) => attempt.kind === kind);
      const hits = rows.filter((attempt) => attempt.correct).length;
      return { kind, attempts: rows.length, accuracy: percent(hits, rows.length) };
    })
    .filter((row) => row.attempts > 0);

  const recent = [...log].reverse().slice(0, 8);

  return (
    <div className={`min-h-surface bg-background text-foreground ${displaySerif.variable}`}>
      <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <header className="max-w-2xl space-y-2">
          <h1 className="font-display text-display">Your progress</h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            {log.length === 0
              ? "No drills answered in this browser yet. Drills write here as you answer, with no account."
              : `Evidence from this browser: ${log.length} answered ${log.length === 1 ? "item" : "items"} across ${activeDays} ${activeDays === 1 ? "day" : "days"}.`}
          </p>
        </header>

        <section aria-labelledby="where-heading" className="mt-8">
          <h2 id="where-heading" className="sr-only">
            Where you are
          </h2>
          {placement ? (
            <div className="rounded-panel border border-primary/40 bg-primary/5 p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                Placement
              </p>
              <p className="mt-1 text-lg font-semibold">{bandLabel(placement.band)}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {Math.round(placement.accuracy * 100)}% on the ladder · about{" "}
                {placement.knownWords.toLocaleString("en-US")} known words
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link
                  href={`/hsk/unit/${placement.unitId}`}
                  className="rounded-chip bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
                >
                  Continue {placement.unitTitle}
                </Link>
                <Link
                  href="/placement"
                  className="rounded-chip border border-border px-3 py-1.5 text-sm font-medium"
                >
                  Retake
                </Link>
              </div>
            </div>
          ) : (
            <div className="rounded-panel border border-dashed border-border p-5">
              <p className="text-sm">
                No placement recorded yet.{" "}
                <Link href="/placement" className="font-medium text-primary underline underline-offset-4">
                  Take the placement ladder
                </Link>{" "}
                to aim the daily plan at the right band.
              </p>
            </div>
          )}
        </section>

        <section aria-labelledby="units-heading" className="mt-6 rounded-panel border border-border p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="units-heading" className="text-base font-semibold">
              Units
            </h2>
            <Link href="/hsk" className="text-sm font-medium text-primary underline underline-offset-4">
              Browse lessons
            </Link>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {completedUnits.length === 0
              ? "No units marked complete in this browser yet. Opening a unit and finishing its lesson records it here."
              : `${completedUnits.length} ${completedUnits.length === 1 ? "unit" : "units"} marked complete in this browser. The daily plan skips them.`}
          </p>
        </section>

        <PaceAgainstNinetyDays completedUnits={completedUnits.length} unitsTotal={unitsTotal} />

        <AtlasStanding />

        <section aria-labelledby="review-heading" className="mt-6 rounded-panel border border-border p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="review-heading" className="text-base font-semibold">
              Spaced review
            </h2>
            <Link href="/review" className="text-sm font-medium text-primary underline underline-offset-4">
              {reviewCards.length === 0 ? "Start a queue" : "Open review"}
            </Link>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {reviewCards.length === 0
              ? "Nothing in the review queue yet. It fills from your placement result and never leaves this device."
              : `${dueLocalReviewCards(reviewCards).length} due now · ${reviewCards.length} cards in this browser · next due ${duePhrase(nextLocalReviewDue(reviewCards))}.`}
          </p>
        </section>

        {log.length === 0 ? (
          <section className="mt-6 rounded-panel border border-border bg-card p-5">
            <p className="text-sm text-muted-foreground">
              Start anywhere. Each drill is independent and takes a couple of minutes.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link href="/drills/tone" className="rounded-chip bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground">
                Tone drill
              </Link>
              <Link href="/drills/grammar" className="rounded-chip border border-border px-3 py-1.5 text-sm font-medium">
                Sentence building
              </Link>
              <Link href="/drills/listening" className="rounded-chip border border-border px-3 py-1.5 text-sm font-medium">
                Listening
              </Link>
            </div>
          </section>
        ) : (
          <>
            <section aria-labelledby="totals-heading" className="mt-6">
              <h2 id="totals-heading" className="sr-only">
                Totals
              </h2>
              <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { label: "Answered", value: String(log.length) },
                  { label: "Correct", value: String(correct) },
                  { label: "Accuracy", value: `${percent(correct, log.length)}%` },
                  { label: "Active days", value: String(activeDays) },
                ].map((total) => (
                  <div key={total.label} className="rounded-chip border border-border bg-card p-3">
                    <dt className="text-xs text-muted-foreground">{total.label}</dt>
                    <dd className="mt-1 text-xl font-semibold tabular-nums">{total.value}</dd>
                  </div>
                ))}
              </dl>
            </section>

            {tones.length > 0 ? (
              <section aria-labelledby="tones-heading" className="mt-8 rounded-panel border border-border p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 id="tones-heading" className="text-base font-semibold">
                    Tone accuracy
                  </h2>
                  <p className="text-xs text-muted-foreground">Every syllable in tone drills</p>
                </div>
                <ul className="mt-4 space-y-2">
                  {tones.map((row) => {
                    const accuracy = percent(row.correct, row.attempts);
                    return (
                      <li key={row.tone} className="flex items-center gap-3 text-sm">
                        <span className="w-24 shrink-0 font-medium">{toneName(row.tone)}</span>
                        <span
                          className="h-2 flex-1 overflow-hidden rounded-full bg-secondary"
                          role="img"
                          aria-label={`${accuracy}% correct`}
                        >
                          <span
                            className={
                              accuracy >= 80
                                ? "block h-full rounded-full bg-success"
                                : accuracy >= 60
                                  ? "block h-full rounded-full bg-warning"
                                  : "block h-full rounded-full bg-danger"
                            }
                            style={{ width: `${Math.max(2, accuracy)}%` }}
                          />
                        </span>
                        <span className="w-24 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                          {accuracy}% · {row.attempts}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                {weak ? (
                  <Link
                    href={`/drills/tone?focus=${weak}`}
                    className="mt-4 inline-flex rounded-chip bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
                  >
                    Repair {toneName(weak)}
                  </Link>
                ) : (
                  <p className="mt-3 text-sm text-muted-foreground">
                    No tone has enough misses to count as a weakness yet.
                  </p>
                )}
              </section>
            ) : null}

            {byKind.length > 0 ? (
              <section aria-labelledby="kinds-heading" className="mt-8 rounded-panel border border-border p-5">
                <h2 id="kinds-heading" className="text-base font-semibold">
                  By drill
                </h2>
                <ul className="mt-3 divide-y divide-border">
                  {byKind.map((row) => (
                    <li key={row.kind} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                      <span className="font-medium">{KIND_LABEL[row.kind]}</span>
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {row.accuracy}% · {row.attempts} answered
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <section aria-labelledby="recent-heading" className="mt-8 rounded-panel border border-border p-5">
              <h2 id="recent-heading" className="text-base font-semibold">
                Recent answers
              </h2>
              <ul className="mt-3 divide-y divide-border">
                {recent.map((attempt, index) => (
                  <li
                    key={`${attempt.at}-${index}`}
                    className="flex items-center justify-between gap-3 py-2 text-sm"
                  >
                    <span className="flex items-center gap-2">
                      <span aria-hidden="true" className={attempt.correct ? "text-success" : "text-danger"}>
                        {attempt.correct ? "✓" : "✗"}
                      </span>
                      <span>{KIND_LABEL[attempt.kind]}</span>
                      <span className="text-xs text-muted-foreground">{bandLabel(attempt.band)}</span>
                    </span>
                    <span className="text-xs text-muted-foreground">{shortTime(attempt.at)}</span>
                  </li>
                ))}
              </ul>
            </section>

            <details className="mt-8 text-sm text-muted-foreground">
              <summary className="cursor-pointer select-none py-1">Forget this browser&apos;s practice history</summary>
              <p className="mt-2">
                This deletes the local attempt log only. Placement results stay.
              </p>
              <button
                type="button"
                onClick={() => {
                  clearPracticeLog();
                  setLog([]);
                }}
                className="mt-2 rounded-chip border border-border px-3 py-1.5 text-sm font-medium text-foreground hover:bg-secondary"
              >
                Delete practice history
              </button>
            </details>
          </>
        )}
      </div>
    </div>
  );
}
