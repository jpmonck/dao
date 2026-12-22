"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, Loader2, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  clearLocalData,
  describeLocalData,
  exportFilename,
  exportLocalData,
  listLocalKeys,
  summarizeLocalData,
  type LocalSummary,
} from "@/lib/product/local-data";

/**
 * Export and delete, for the data this device actually holds.
 *
 * The summary is read in a mount effect, never in a `useState` initialiser:
 * the initialiser also runs on the server, where there is no storage, and the
 * two answers would disagree during hydration.
 *
 * Deletion is deliberately two steps and reports its result. A single button
 * that says "clear" and then shows a cheerful toast is how learners lose a
 * month of review cards they did not mean to drop.
 */
type Phase = "idle" | "confirm" | "cleared";

export function DataControls() {
  const [summary, setSummary] = useState<LocalSummary | null>(null);
  const [keys, setKeys] = useState<string[]>([]);
  const [phase, setPhase] = useState<Phase>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const refresh = useCallback(() => {
    setSummary(summarizeLocalData());
    setKeys(listLocalKeys());
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  function download() {
    const exportedAt = new Date().toISOString();
    const dump = exportLocalData(exportedAt);
    setProblem(null);

    try {
      const blob = new Blob([JSON.stringify(dump, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = exportFilename(exportedAt);
      anchor.rel = "noopener";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      // Give the browser a beat to start the download before releasing the URL.
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
      const count = Object.keys(dump.data).length;
      setMessage(
        count === 1
          ? "Downloaded a copy of 1 saved entry."
          : `Downloaded a copy of ${count} saved entries.`,
      );
    } catch {
      setProblem("The browser blocked the download. Try again from a normal window.");
    }
  }

  function clear() {
    const result = clearLocalData();
    refresh();
    setPhase("cleared");

    if (result.failed.length > 0) {
      setMessage(null);
      setProblem(
        `${result.failed.length} of ${result.failed.length + result.removed} saved entries could not be deleted by the browser. Nothing was hidden: they are still listed above.`,
      );
      return;
    }

    setProblem(null);
    setMessage(
      result.removed === 0
        ? "There was nothing saved to clear."
        : `Cleared ${result.removed} ${result.removed === 1 ? "saved entry" : "saved entries"} from this device.`,
    );
  }

  function reset() {
    setPhase("idle");
    setMessage(null);
    setProblem(null);
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-text-muted">
        Your progress, review cards, notes and practice history are saved in this
        browser, on this device. An account copies your progress between
        devices; it never holds the only copy.
      </p>

      <div className="flex flex-wrap items-center gap-3 rounded-panel border border-border bg-surface-raised px-4 py-3">
        <span className="text-sm font-medium text-text">
          {summary === null ? "Checking this device…" : describeLocalData(summary)}
        </span>
      </div>

      {keys.length > 0 ? (
        <details className="rounded-panel border border-border px-4 py-3">
          <summary className="cursor-pointer text-sm font-medium text-text">
            What is saved here
          </summary>
          <ul className="mt-3 space-y-1 font-mono text-xs text-text-muted">
            {keys.map((key) => (
              <li key={key}>{key}</li>
            ))}
          </ul>
        </details>
      ) : null}

      <div className="flex flex-wrap gap-3">
        <Button variant="outline" onClick={download} disabled={summary === null}>
          <Download aria-hidden="true" />
          Download a copy
        </Button>

        {phase === "idle" ? (
          <Button variant="outline" onClick={() => setPhase("confirm")} disabled={summary === null || keys.length === 0}>
            <Trash2 aria-hidden="true" />
            Clear this device
          </Button>
        ) : null}
      </div>

      {phase === "confirm" ? (
        <div
          role="alertdialog"
          aria-label="Confirm clearing saved data"
          className="space-y-3 rounded-panel border border-danger/40 bg-danger/10 px-4 py-4"
        >
          <p className="text-sm text-text">
            This deletes everything saved on this device: completed units, review
            cards, exam attempts, speaking takes and notes. It cannot be undone
            without the copy you downloaded. Your theme choice stays.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button variant="destructive" size="sm" onClick={clear}>
              <Trash2 aria-hidden="true" />
              Yes, clear it
            </Button>
            <Button variant="ghost" size="sm" onClick={reset}>
              Keep my progress
            </Button>
          </div>
        </div>
      ) : null}

      {phase === "cleared" && summary !== null ? (
        <Button variant="ghost" size="sm" onClick={reset}>
          Done
        </Button>
      ) : null}

      {message ? (
        <p role="status" className="text-sm text-success">
          {message}
        </p>
      ) : null}

      {problem ? (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      ) : null}
    </div>
  );
}

/** A spinner for the initial read, exported so the page ships one component. */
export function DataControlsFallback() {
  return (
    <div className="flex items-center gap-2 text-sm text-text-muted">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      Checking this device…
    </div>
  );
}
