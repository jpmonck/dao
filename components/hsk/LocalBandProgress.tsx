"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { readCompletedUnits } from "@/lib/hsk/local-progress";

interface BandUnit {
  id: string;
  index: number;
  title: string;
}

const BAND_LABELS: Record<number, string> = {
  1: "HSK 1",
  2: "HSK 2",
  3: "HSK 3",
  4: "HSK 4",
  5: "HSK 5",
  6: "HSK 6",
  7: "HSK 7-9",
};

/** `hsk2-u001` → 2. Null when the id is not a spine unit. */
function bandOfUnit(unitId: string): number | null {
  const match = /^hsk([1-7])-u\d{3}$/.exec(unitId);
  return match ? Number(match[1]) : null;
}

/**
 * Completion is local, so the band page has to read it after hydration. The
 * server still renders the list; this only adds an honest count and a resume
 * link on top.
 */
export function LocalBandProgress({ units }: { units: BandUnit[] }) {
  const [completed, setCompleted] = useState<string[] | null>(null);

  useEffect(() => {
    setCompleted(readCompletedUnits());
  }, []);

  if (!completed || units.length === 0) return null;

  const done = units.filter((unit) => completed.includes(unit.id));
  const next = units.find((unit) => !completed.includes(unit.id)) ?? null;
  const band = bandOfUnit(units[0]?.id ?? "");
  const nextBand = band !== null && band < 7 ? band + 1 : null;

  return (
    <div className="mt-6 rounded-panel border border-border bg-card p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">
          {done.length} of {units.length} units complete
        </h2>
        <p className="text-xs text-muted-foreground">This browser only</p>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        {next ? (
          band !== null ? (
            <>
              Next up: Unit {next.index}, {next.title} ({BAND_LABELS[band]}).
            </>
          ) : (
            <>Next up: Unit {next.index}, {next.title}.</>
          )
        ) : (
          <>
            Every unit in {band === null ? "this band" : BAND_LABELS[band]} is
            marked complete.
          </>
        )}
      </p>
      {!next && band !== null ? (
        <p className="mt-1 text-sm text-muted-foreground">
          {nextBand !== null
            ? `You have completed ${BAND_LABELS[band]}. The daily plan now works at ${BAND_LABELS[nextBand]} — the next unit is waiting on Today.`
            : "That is the end of the course. What is left is keeping it — review, reading and speaking — rather than another unit."}
        </p>
      ) : null}
      {next ? (
        <Link
          href={`/hsk/unit/${next.id}`}
          className="mt-3 inline-flex rounded-chip bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
        >
          Continue Unit {next.index}
        </Link>
      ) : (
        <Link href="/today" className="mt-3 inline-flex rounded-chip border border-border px-3 py-1.5 text-sm font-medium">
          Continue on Today
        </Link>
      )}
    </div>
  );
}
