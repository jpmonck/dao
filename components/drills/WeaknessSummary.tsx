"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import {
  readPracticeLog,
  toneAccuracy,
  type ToneAccuracy,
} from "@/lib/drills/local-log";
import { toneName } from "@/lib/drills/minimal-pairs";

/**
 * Evidence from this browser only. No account, no sync, no invented numbers:
 * before the first drill this renders a prompt, not a chart.
 */
export function WeaknessSummary() {
  const [rows, setRows] = useState<ToneAccuracy[] | null>(null);

  useEffect(() => {
    setRows(toneAccuracy(readPracticeLog()).filter((row) => row.attempts > 0));
  }, []);

  if (rows === null) {
    return (
      <section className="mt-8 rounded-panel border p-5">
        <h2 className="text-base font-semibold">Your tone evidence</h2>
        <p className="mt-1 text-sm text-text-muted">
          Reading this browser&apos;s practice log…
        </p>
      </section>
    );
  }

  if (rows.length === 0) {
    return (
      <section className="mt-8 rounded-panel border p-5">
        <h2 className="text-base font-semibold">Your tone evidence</h2>
        <p className="mt-1 text-sm text-text-muted">
          Nothing recorded yet. Answer a few tone trials and this fills in; the
          daily plan uses it to decide what to repair.
        </p>
        <Link
          href="/drills/tone"
          className="mt-3 inline-flex rounded-chip border px-3 py-1.5 text-sm font-medium hover:bg-background"
        >
          Start a tone set
        </Link>
      </section>
    );
  }

  const weakest = rows[0];

  return (
    <section className="mt-8 rounded-panel border p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">Your tone evidence</h2>
        <p className="text-xs text-text-muted">
          This browser only · {rows.reduce((total, row) => total + row.attempts, 0)} attempts
        </p>
      </div>

      <ul className="mt-4 space-y-2">
        {rows.map((row) => {
          const accuracy = Math.round((1 - row.missRate) * 100);
          return (
            <li key={row.tone} className="flex items-center gap-3 text-sm">
              <span className="w-24 shrink-0 font-medium">{toneName(row.tone)}</span>
              <span
                className="h-2 flex-1 overflow-hidden rounded-full bg-surface"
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
              <span className="w-24 shrink-0 text-right text-xs tabular-nums text-text-muted">
                {accuracy}% · {row.attempts}
              </span>
            </li>
          );
        })}
      </ul>

      {weakest && weakest.missRate >= 0.25 ? (
        <Link
          href={`/drills/tone?focus=${weakest.tone}`}
          className="mt-4 inline-flex rounded-chip bg-brand px-3 py-1.5 text-sm font-medium text-brand-contrast transition-colors hover:bg-brand/90"
        >
          Drill {toneName(weakest.tone)} next
        </Link>
      ) : (
        <p className="mt-3 text-sm text-text-muted">
          No tone stands out as a weakness yet. Keep the evidence coming.
        </p>
      )}
    </section>
  );
}
