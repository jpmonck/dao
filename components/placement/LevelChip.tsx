"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { bandLabel } from "@/lib/placement/test";
import {
  clearStoredPlacement,
  readStoredPlacement,
  type StoredPlacement,
} from "@/lib/placement/local";

const CHIP_BASE =
  "rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-slate-700";

/**
 * The placement result is browser-local, so the dashboard cannot know it on the
 * server. This renders the plain call to action on first paint (matching the
 * server HTML) and upgrades to the learner's level once storage is read.
 */
export function LevelChip() {
  const [placement, setPlacement] = useState<StoredPlacement | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setPlacement(readStoredPlacement());
    setReady(true);
  }, []);

  if (!ready || !placement) {
    return (
      <Link href="/placement" className={`${CHIP_BASE} hover:bg-gray-50 dark:hover:bg-slate-800`}>
        Check my level
      </Link>
    );
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Link
        href={`/hsk/unit/${placement.unitId}`}
        className={`${CHIP_BASE} bg-blue-50 text-blue-900 hover:bg-blue-100 dark:bg-blue-950/50 dark:text-blue-100 dark:hover:bg-blue-950`}
        title={`Placement: ${bandLabel(placement.band)} · ${Math.round(
          placement.accuracy * 100,
        )}% accuracy${placement.knownWords > 0 ? ` · about ${placement.knownWords} words` : ""}`}
      >
        Continue {bandLabel(placement.band)} · {placement.unitTitle}
      </Link>
      <button
        type="button"
        onClick={() => {
          clearStoredPlacement();
          setPlacement(null);
        }}
        className="text-xs text-gray-500 underline underline-offset-2 hover:text-gray-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:text-gray-400 dark:hover:text-gray-100"
      >
        Retake placement
      </button>
    </span>
  );
}
