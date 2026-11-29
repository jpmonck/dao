"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { bandLabel } from "@/lib/placement/test";
import { readStoredPlacement, type StoredPlacement } from "@/lib/placement/local";

/**
 * The HSK overview is public and server-rendered, so a placement result can
 * only appear after the browser is read. Until then the honest call to action
 * is the same one the server ships.
 */
export function PlacementBanner() {
  const [placement, setPlacement] = useState<StoredPlacement | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setPlacement(readStoredPlacement());
    setReady(true);
  }, []);

  if (!ready || !placement) {
    return (
      <section className="mt-6 rounded-panel border border-dashed border-primary/50 bg-primary/5 px-4 py-3">
        <p className="text-sm">
          Not sure where to start?{" "}
          <Link href="/placement" className="font-medium text-primary underline underline-offset-4">
            Take the placement ladder
          </Link>{" "}
          — it takes a few minutes and writes nothing to an account.
        </p>
      </section>
    );
  }

  return (
    <section className="mt-6 rounded-panel border border-primary/40 bg-primary/5 px-4 py-3">
      <p className="text-sm">
        Your placement: <strong>{bandLabel(placement.band)}</strong>.{" "}
        <Link
          href={`/hsk/unit/${placement.unitId}`}
          className="font-medium text-primary underline underline-offset-4"
        >
          Continue with {placement.unitTitle}
        </Link>
        .{" "}
        <Link href="/placement" className="text-muted-foreground underline underline-offset-4">
          Retake
        </Link>
      </p>
    </section>
  );
}
