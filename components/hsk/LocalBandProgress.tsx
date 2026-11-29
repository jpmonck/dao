"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { readCompletedUnits } from "@/lib/hsk/local-progress";

interface BandUnit {
  id: string;
  index: number;
  title: string;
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

  return (
    <div className="mt-6 rounded-panel border border-border bg-card p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">
          {done.length} of {units.length} units complete
        </h2>
        <p className="text-xs text-muted-foreground">This browser only</p>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        {next
          ? `Next up: Unit ${next.index}, ${next.title}.`
          : "Every unit in this band is marked complete."}
      </p>
      {next ? (
        <Link
          href={`/hsk/unit/${next.id}`}
          className="mt-3 inline-flex rounded-chip bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
        >
          Continue Unit {next.index}
        </Link>
      ) : (
        <Link href="/plan" className="mt-3 inline-flex rounded-chip border border-border px-3 py-1.5 text-sm font-medium">
          See today&apos;s plan
        </Link>
      )}
    </div>
  );
}
