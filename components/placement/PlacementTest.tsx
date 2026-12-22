"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { HskBand } from "@/content/schema";
import {
  bandLabel,
  gradePlacement,
  type PlacementResponse,
  type PlacementTest as PlacementTestData,
} from "@/lib/placement/test";
import { saveStoredPlacement, toStoredPlacement } from "@/lib/placement/local";
import { describeFailure } from "@/lib/net/transport";
import { cn } from "@/lib/utils";

export interface PlacementTestProps {
  /** Built on the server from the real corpus. */
  test: PlacementTestData;
  /** The learner's band guess, used to fetch a fresh set on restart. */
  band: HskBand;
  /** Requested item count for a restart. Defaults to the current test length. */
  count?: number;
}

const numberFormat = new Intl.NumberFormat("en-US");

function percent(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.round((part / whole) * 100);
}

/**
 * One item at a time, four glosses, no feedback. This is a placement test, not
 * a drill: showing "correct/incorrect" mid-test would turn it into practice and
 * teach the very items it is measuring. Selection is separate from advancing so
 * a learner can change their mind with keys 1-4 before pressing Enter.
 */
export function PlacementTest({ test, band, count = test.maxItems }: PlacementTestProps) {
  const [activeTest, setActiveTest] = useState<PlacementTestData>(test);
  const [itemIndex, setItemIndex] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [responses, setResponses] = useState<PlacementResponse[]>([]);
  const [phase, setPhase] = useState<"test" | "report">("test");
  const [showPinyin, setShowPinyin] = useState(true);
  const [announcement, setAnnouncement] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reportRef = useRef<HTMLHeadingElement | null>(null);
  /** Null until the report tries to keep the result; then whether it landed. */
  const [placementSaved, setPlacementSaved] = useState<boolean | null>(null);

  const items = activeTest.items;
  const total = items.length;
  const current = phase === "test" ? items[itemIndex] ?? null : null;

  const result = useMemo(
    () => gradePlacement(activeTest, responses),
    [activeTest, responses],
  );

  // A new server-rendered test (for example, a band link) replaces the set.
  useEffect(() => {
    setActiveTest(test);
    setItemIndex(0);
    setSelectedId(null);
    setResponses([]);
    setPhase("test");
    setAnnouncement("");
    setError(null);
  }, [test]);

  useEffect(() => {
    if (phase !== "report") return;
    reportRef.current?.focus();
  }, [phase]);

  // Keep the result in this browser so the dashboard can offer "continue at
  // your level" without an account. Skipped tests (nothing answered) are not a
  // placement and must not overwrite a real one.
  useEffect(() => {
    if (phase !== "report" || result.answered === 0) return;
    const write = saveStoredPlacement(toStoredPlacement(result));
    setPlacementSaved(write.saved);
  }, [phase, result]);

  const chooseOption = useCallback(
    (index: number) => {
      if (phase !== "test" || !current) return;
      const option = current.options[index];
      if (!option) return;
      setSelectedId(option.id);
      setAnnouncement(`Option ${index + 1} selected.`);
    },
    [current, phase],
  );

  const advance = useCallback(
    (record: boolean) => {
      if (phase !== "test" || !current) return;

      const next =
        record && selectedId
          ? [...responses, { itemId: current.id, optionId: selectedId }]
          : responses;

      if (itemIndex >= total - 1) {
        setResponses(next);
        setPhase("report");
        setAnnouncement("Test complete. Your placement estimate is ready.");
        return;
      }

      setResponses(next);
      setItemIndex(itemIndex + 1);
      setSelectedId(null);
      setAnnouncement(`Item ${itemIndex + 2} of ${total}.`);
    },
    [current, itemIndex, phase, responses, selectedId, total],
  );

  // Keep the keyboard handler off the render path so it never sees a stale
  // closure after an advance.
  const handlersRef = useRef({ phase, selectedId, chooseOption, advance });
  handlersRef.current = { phase, selectedId, chooseOption, advance };

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.isContentEditable) return;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      const state = handlersRef.current;
      if (state.phase !== "test") return;

      if (/^[1-4]$/.test(event.key)) {
        event.preventDefault();
        state.chooseOption(Number(event.key) - 1);
        return;
      }

      if (event.key === "Enter" && state.selectedId) {
        event.preventDefault();
        state.advance(true);
      }
    };

    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const restart = useCallback(async () => {
    const nextSeed = (activeTest.seed + 1) >>> 0;
    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams({
        band: String(band),
        count: String(count),
        seed: String(nextSeed),
      });
      const response = await fetch(`/api/placement?${params.toString()}`, {
        cache: "no-store",
      });
      if (!response.ok) {
        throw new Error(`Could not load a new test (HTTP ${response.status}).`);
      }

      const payload = (await response.json()) as PlacementTestData;
      if (!payload || !Array.isArray(payload.items) || payload.items.length === 0) {
        throw new Error("The placement response was malformed.");
      }

      setActiveTest(payload);
      setItemIndex(0);
      setSelectedId(null);
      setResponses([]);
      setPhase("test");
      setAnnouncement(`New test loaded. Question 1 of ${payload.items.length}.`);
    } catch (caught) {
      // The test already on screen is untouched by a failed replacement.
      setError(describeFailure("placement-set", caught));
    } finally {
      setLoading(false);
    }
  }, [activeTest.seed, band, count]);

  if (total === 0) {
    return (
      <p role="alert" className="text-sm text-destructive">
        The placement test could not be built from the course material. Try again later.
      </p>
    );
  }

  if (phase === "report") {
    return (
      <section aria-labelledby="placement-report-heading" className="space-y-6">
        <div aria-live="polite" className="sr-only">
          {announcement}
        </div>

        <header className="space-y-2">
          <h2
            id="placement-report-heading"
            ref={reportRef}
            tabIndex={-1}
            className="text-2xl font-semibold tracking-tight focus-visible:outline-none"
          >
            Your placement estimate
          </h2>
          <p className="text-base leading-relaxed">
            You will start at{" "}
            <strong className="font-semibold">
              {bandLabel(result.estimatedBand)}
            </strong>
            , unit{" "}
            <Link
              href={`/hsk/unit/${result.recommendedUnitId}`}
              className="font-medium underline underline-offset-4 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              {result.recommendedUnitTitle}
            </Link>
            .
          </p>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {result.rationale}
          </p>
          {placementSaved !== null ? (
            <p className="text-xs leading-relaxed text-muted-foreground">
              {placementSaved
                ? "Kept in this browser so the dashboard can offer this band next time. Nothing was sent anywhere."
                : "This browser refused to keep the result — storage is full or blocked. It is on this screen only, so the dashboard will not offer this band next time."}
            </p>
          ) : null}
        </header>

        <dl className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-chip border border-border bg-card p-4">
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Confidence
            </dt>
            <dd className="mt-1 text-lg font-semibold capitalize">
              {result.confidence}
            </dd>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {result.confidenceReason}
            </p>
          </div>
          <div className="rounded-chip border border-border bg-card p-4">
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Estimated known words
            </dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums">
              {numberFormat.format(result.estimatedKnownWords)}
            </dd>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Chance-corrected, so a guess is not counted as vocabulary.
            </p>
          </div>
          <div className="rounded-chip border border-border bg-card p-4">
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Answered
            </dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums">
              {result.correct} of {result.answered}
            </dd>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {total - result.answered} of {total} questions skipped.
            </p>
          </div>
        </dl>

        <section aria-labelledby="placement-bands-heading">
          <h3
            id="placement-bands-heading"
            className="text-sm font-semibold uppercase tracking-wide text-muted-foreground"
          >
            Band by band
          </h3>
          {/*
            A real table, not a flex row: the band, the count and the percentage
            are three separate facts. Laying them out as adjacent spans made
            screen readers (and copied text) read "HSK 16 / 6 (100%)".
          */}
          <table className="mt-3 w-full border-collapse text-sm">
            <caption className="sr-only">
              Accuracy by HSK band. The bar repeats the accuracy percentage.
            </caption>
            <thead>
              <tr className="text-[11px] uppercase tracking-wide text-muted-foreground">
                <th scope="col" className="pb-2 text-left font-semibold">
                  Band
                </th>
                <th scope="col" className="pb-2 pl-3 text-right font-semibold">
                  Correct
                </th>
                <th scope="col" className="pb-2 pl-3 text-left font-semibold">
                  Accuracy
                </th>
              </tr>
            </thead>
            <tbody>
              {result.perBand.map((row) => {
                const isEstimate = row.band === result.estimatedBand;
                const accuracy = percent(row.correct, row.answered);
                const skipped = row.answered === 0;
                return (
                  <tr key={row.band} className="border-t border-border">
                    <th
                      scope="row"
                      className="whitespace-nowrap py-2 pr-2 text-left font-medium"
                    >
                      {bandLabel(row.band)}
                      {isEstimate ? (
                        <>
                          {/* Keeps the badge off the band's text run, for
                              screen readers and copy-paste. */}
                          <span className="sr-only"> — </span>
                          <span className="ml-2 rounded-chip border border-border px-1.5 py-0.5 align-middle text-[11px] font-normal uppercase tracking-wide text-muted-foreground">
                            your estimate
                          </span>
                        </>
                      ) : null}
                    </th>
                    <td className="whitespace-nowrap py-2 pl-3 text-right tabular-nums text-muted-foreground">
                      {skipped ? "—" : `${row.correct} of ${row.answered}`}
                    </td>
                    <td className="w-[45%] py-2 pl-3">
                      <div className="flex items-center gap-2">
                        <span className="w-20 shrink-0 tabular-nums text-muted-foreground">
                          {skipped ? "no answers" : `${accuracy}%`}
                        </span>
                        <span
                          aria-hidden="true"
                          className="h-2 flex-1 overflow-hidden rounded-full bg-secondary"
                        >
                          <span
                            className={cn(
                              "block h-full rounded-full",
                              isEstimate ? "bg-primary" : "bg-primary/50",
                            )}
                            style={{ width: `${accuracy}%` }}
                          />
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        <section
          aria-labelledby="placement-limits-heading"
          className="rounded-chip border border-border bg-card p-4"
        >
          <h3 id="placement-limits-heading" className="text-sm font-semibold">
            What this cannot measure
          </h3>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            This test measures recognition of written vocabulary with four
            options. It cannot measure speaking, tone production, listening, or
            handwriting, and it does not test grammar under time pressure. Use
            the placement as a starting point; adjust after your first week if a
            unit feels too easy or too hard.
          </p>
        </section>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void restart()}
            disabled={loading}
            className="inline-flex rounded-chip bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            {loading ? "Loading a new test..." : "Take it again with new questions"}
          </button>
          <Link
            href={`/hsk/${result.estimatedBand === 7 ? "7-9" : result.estimatedBand}`}
            className="inline-flex rounded-chip border border-border bg-background px-4 py-2 text-sm font-medium hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            Browse {bandLabel(result.estimatedBand)}
          </Link>
        </div>
        <p className="text-xs text-muted-foreground">
          A retake draws a different set of words from the same bands.
        </p>

        {error ? (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-2 text-sm text-destructive"
          >
            <p>{error}</p>
            <button
              type="button"
              onClick={() => void restart()}
              disabled={loading}
              className="inline-flex rounded-chip border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-secondary disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Try again
            </button>
          </div>
        ) : null}
      </section>
    );
  }

  if (!current) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Loading the next item...
      </p>
    );
  }

  const progress = percent(itemIndex, total);

  return (
    <div className="space-y-5">
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium tabular-nums">
          Item {itemIndex + 1} of {total}
        </p>
        <label className="flex items-center gap-2 py-1 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={showPinyin}
            onChange={(event) => setShowPinyin(event.target.checked)}
            className="h-4 w-4 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          />
          Pinyin aid for HSK 1-2 questions
        </label>
      </div>

      <div
        role="progressbar"
        aria-label="Placement test progress"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={itemIndex}
        className="h-1 w-full overflow-hidden rounded-full bg-secondary"
      >
        <div
          className="h-full rounded-full bg-primary transition-[width]"
          style={{ width: `${progress}%` }}
        />
      </div>

      <section
        aria-label="Prompt"
        className="rounded-chip border border-border bg-card p-5 text-center"
      >
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {bandLabel(current.band)}
        </p>
        <p
          lang="zh-CN"
          className="mt-2 break-words text-4xl font-semibold leading-tight sm:text-5xl"
        >
          {current.hanzi}
        </p>
        {showPinyin && current.band <= 2 ? (
          <p className="mt-2 text-base text-muted-foreground">
            {current.pinyin}
          </p>
        ) : null}
        <p className="mt-3 text-sm text-muted-foreground">
          Choose the English meaning.
        </p>
      </section>

      <div
        role="group"
        aria-label="Answer options"
        className="grid grid-cols-1 gap-2"
      >
        {current.options.map((option, index) => {
          const selected = option.id === selectedId;
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => chooseOption(index)}
              aria-pressed={selected}
              aria-label={`Option ${index + 1}: ${option.gloss}`}
              className={cn(
                "flex min-h-[3.5rem] w-full items-start gap-3 rounded-chip border px-4 py-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                selected
                  ? "border-primary bg-primary/10"
                  : "border-border bg-background hover:border-primary/60 hover:bg-secondary",
              )}
            >
              <span
                aria-hidden="true"
                className="w-4 shrink-0 pt-0.5 text-xs tabular-nums text-muted-foreground"
              >
                {index + 1}
              </span>
              <span className="break-words">{option.gloss}</span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => advance(true)}
          disabled={!selectedId}
          className="inline-flex rounded-chip bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          {itemIndex >= total - 1 ? "Finish and see estimate" : "Next question"}
        </button>
        <button
          type="button"
          onClick={() => advance(false)}
          className="inline-flex rounded-chip border border-border bg-background px-4 py-2 text-sm font-medium hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          I don&apos;t know
        </button>
      </div>

      <p className="text-xs leading-relaxed text-muted-foreground">
        No feedback is shown during the test. Keys 1-4 choose an option and Enter
        continues; skipping a question is allowed and is not counted as wrong.
      </p>

      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-2 text-sm text-destructive"
        >
          <p>{error}</p>
          <button
            type="button"
            onClick={() => void restart()}
            disabled={loading}
            className="inline-flex rounded-chip border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-secondary disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            Try again
          </button>
        </div>
      ) : null}
    </div>
  );
}
