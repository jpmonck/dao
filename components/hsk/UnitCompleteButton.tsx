"use client";

import { useEffect, useState } from "react";

import { isUnitComplete, markUnitComplete } from "@/lib/hsk/local-progress";

/**
 * Guests have no account row to tick, so completion lives in this browser.
 * The lesson player also marks automatically when a session finishes; this
 * button is for someone who read the unit without playing every prompt.
 */
export function UnitCompleteButton({ unitId }: { unitId: string }) {
  const [complete, setComplete] = useState(false);

  useEffect(() => {
    setComplete(isUnitComplete(unitId));
  }, [unitId]);

  return (
    <button
      type="button"
      aria-pressed={complete}
      onClick={() => {
        if (complete) return;
        markUnitComplete(unitId);
        setComplete(true);
      }}
      className={
        complete
          ? "rounded-chip border border-success/40 bg-success/10 px-3 py-1.5 text-sm font-medium text-success"
          : "rounded-chip border border-border px-3 py-1.5 text-sm font-medium hover:bg-secondary"
      }
    >
      {complete ? "Unit complete ✓" : "Mark unit complete"}
    </button>
  );
}
