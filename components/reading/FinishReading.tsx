'use client';

import { useEffect, useState } from 'react';

import { recordReadingCompletion, recordedReadingCompletion } from '@/lib/atlas/evidence';

/**
 * Finish a reading item.
 *
 * Reading is the one input loop where "done" has no test attached: the text was
 * measured at 95%+ coverage for the chosen band, so finishing it is the event
 * worth recording. The record goes into the same evidence store every drill
 * writes to, under `reading.input`, and writing it twice for the same item is a
 * no-op — a page reload must not count as a second reading.
 */
export function FinishReading({
  itemId,
  title,
  band,
  coverage,
  characters,
}: {
  itemId: string;
  title: string;
  band: number;
  /** Measured coverage ratio at this band, 0–1. */
  coverage: number;
  characters: number;
}) {
  const [done, setDone] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setDone(Boolean(recordedReadingCompletion(itemId)));
  }, [itemId]);

  function finish() {
    recordReadingCompletion({ itemId, title, band, coverage, characters });
    // Read the record back rather than assuming the write landed: a blocked
    // quota returns the in-memory list, so only storage can answer this.
    const saved = Boolean(recordedReadingCompletion(itemId));
    setDone(saved);
    setFailed(!saved);
  }

  if (done) {
    return (
      <p className="text-sm text-muted-foreground" role="status">
        Recorded. This item is in your reading history, on this device.
      </p>
    );
  }

  if (failed) {
    return (
      <p className="text-sm text-destructive" role="alert">
        This browser refused to store the reading, so nothing was added to your
        history. The text is still open; try again in a moment.
      </p>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        onClick={finish}
        className="rounded-chip border border-border bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        Finished reading
      </button>
      <span className="text-xs leading-relaxed text-muted-foreground">
        No quiz. Finishing is the evidence; it is stored in the browser and needs no account.
      </span>
    </div>
  );
}
