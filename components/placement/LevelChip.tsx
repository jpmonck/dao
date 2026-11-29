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
  "rounded-chip border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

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
 <Link href="/placement" className={`${CHIP_BASE} hover:bg-background`}>
 Check my level
 </Link>
 );
 }
 return (
 <span className="inline-flex flex-wrap items-center gap-2">
 <Link
 href={`/hsk/unit/${placement.unitId}`}
 className={`${CHIP_BASE} bg-brand/10 text-brand hover:bg-brand/10`}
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
 className="text-xs text-text-muted underline underline-offset-2 hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
 >
 Retake placement
 </button>
 </span>
 );
}
