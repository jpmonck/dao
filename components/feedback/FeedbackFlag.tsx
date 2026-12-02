"use client";

/**
 * The small flag that appears on a study surface.
 *
 * It is deliberately one control, not a banner: a learner who is mid-exercise
 * should be able to ignore it. Opening it captures the current context once,
 * saves the report in this browser, and offers the three useful exits — copy the
 * text, download a file, or copy a link. None of them upload anything.
 */

import { useEffect, useId, useRef, useState } from "react";
import { Check, Copy, Download, Flag, Link2, X } from "lucide-react";

import { copyText, downloadText } from "@/lib/feedback/export";
import { captureFeedbackReport } from "@/lib/feedback/local";
import {
  FEEDBACK_LIMITS,
  feedbackFileName,
  feedbackLink,
  feedbackReportJson,
  formatFeedbackReport,
  decodeFeedbackFragment,
} from "@/lib/feedback/report";
import type { FeedbackDraft, FeedbackReport, FeedbackSurface } from "@/lib/feedback/types";
import { cap } from "@/lib/feedback/types";

/** One shared report per page load, so a result list does not repeat the panel. */
let sharedReportClaimed = false;

export interface FeedbackFlagProps {
  surface: FeedbackSurface;
  surfaceDetail: string;
  unitId?: string | null;
  exerciseId?: string | null;
  readingItemId?: string | null;
  paperId?: string | null;
  exchangeId?: string | null;
  lessonId?: string | null;
  prompt: string;
  answer?: string | null;
  expected?: string | null;
  label?: string;
  className?: string;
  /** A bare flag icon for dense surfaces (one dialogue line among ten). */
  iconOnly?: boolean;
}

function currentRoute(): string {
  if (typeof window === "undefined") return "/";
  return cap(`${window.location.pathname}${window.location.search}`, FEEDBACK_LIMITS.route);
}

function currentViewport(): number {
  return typeof window === "undefined" ? 0 : window.innerWidth;
}

export function FeedbackFlag({
  surface,
  surfaceDetail,
  unitId = null,
  exerciseId = null,
  readingItemId = null,
  paperId = null,
  exchangeId = null,
  lessonId = null,
  prompt,
  answer = "",
  expected = null,
  label = "Flag a problem",
  className = "",
  iconOnly = false,
}: FeedbackFlagProps) {
  const id = useId();
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [report, setReport] = useState<FeedbackReport | null>(null);
  const [message, setMessage] = useState("");
  const [shared, setShared] = useState<FeedbackReport | null>(null);

  const contextKey = [
    surface,
    unitId,
    exerciseId,
    readingItemId,
    paperId,
    exchangeId,
    lessonId,
    prompt,
  ].join("|");

  useEffect(() => {
    setOpen(false);
    setNote("");
    setReport(null);
    setMessage("");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the fields above
    // are the whole identity of the thing being flagged.
  }, [contextKey]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const hash = window.location.hash;
    if (!hash.startsWith("#report=")) {
      sharedReportClaimed = false;
      return;
    }
    if (sharedReportClaimed) return;
    sharedReportClaimed = true;
    const decoded = decodeFeedbackFragment(hash);
    if (decoded) setShared(decoded);
  }, []);

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => textareaRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const draft = (): FeedbackDraft => ({
    route: currentRoute(),
    surface,
    surfaceDetail,
    unitId,
    exerciseId,
    readingItemId,
    paperId,
    exchangeId,
    lessonId,
    prompt,
    answer: answer ?? "",
    expected,
    note,
  });

  const persist = (): FeedbackReport =>
    captureFeedbackReport(draft(), { viewportWidth: currentViewport() });

  async function onCopy() {
    const captured = persist();
    setReport(captured);
    const copied = await copyText(formatFeedbackReport(captured));
    setMessage(copied ? "Report copied. Paste it into the chat." : "Copy failed — download instead.");
  }

  function onDownload() {
    const captured = persist();
    setReport(captured);
    downloadText(feedbackFileName(captured), formatFeedbackReport(captured));
    setMessage("Report downloaded. Send the file when you choose.");
  }

  async function onLink() {
    const captured = persist();
    setReport(captured);
    const link = feedbackLink(captured);
    if (!link) {
      setMessage("Too long for a link. Copy the report text instead.");
      return;
    }
    const copied = await copyText(link);
    setMessage(copied ? "Link copied. It opens on this route with no backend." : "Copy failed — use the text.");
  }

  async function onJson() {
    const captured = persist();
    setReport(captured);
    const copied = await copyText(feedbackReportJson(captured));
    setMessage(copied ? "JSON copied for a future importer." : "Copy failed.");
  }

  function onSave() {
    const captured = persist();
    setReport(captured);
    setMessage(`Saved in this browser as ${captured.id}.`);
  }

  function closeShared() {
    setShared(null);
    sharedReportClaimed = false;
    if (typeof window !== "undefined" && window.location.hash.startsWith("#report=")) {
      window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    }
  }

  return (
    <div className={className}>
      {shared ? (
        <section
          className="mb-3 w-full max-w-2xl rounded-xl border border-amber-400/50 bg-amber-50/60 p-3 text-sm dark:bg-amber-950/20"
          aria-label="Shared bug report"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="font-medium">Shared bug report</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Someone sent this link. It was decoded in your browser; nothing was fetched.
              </p>
            </div>
            <button
              type="button"
              onClick={closeShared}
              className="rounded-full p-1 text-muted-foreground hover:bg-muted"
              aria-label="Close shared bug report"
            >
              <X className="size-4" />
            </button>
          </div>
          <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-background/80 p-2 text-[11px] leading-relaxed">
            {formatFeedbackReport(shared)}
          </pre>
          <button
            type="button"
            onClick={() => void copyText(formatFeedbackReport(shared))}
            className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs hover:bg-muted"
          >
            <Copy className="size-3.5" />
            Copy this report
          </button>
        </section>
      ) : null}

      {iconOnly ? (
        <button
          type="button"
          onClick={() => {
            setOpen((value) => !value);
            setMessage("");
          }}
          aria-expanded={open}
          aria-controls={`${id}-panel`}
          aria-label={label}
          className="inline-flex h-8 w-8 items-center justify-center rounded-chip border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground pointer-coarse:size-11"
        >
          <Flag className="size-4" />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => {
            setOpen((value) => !value);
            setMessage("");
          }}
          aria-expanded={open}
          aria-controls={`${id}-panel`}
          className="inline-flex items-center gap-1.5 rounded-full border border-border/70 px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground pointer-coarse:min-h-11 pointer-coarse:px-3.5"
        >
          <Flag className="size-3" />
          {label}
        </button>
      )}

      {open ? (
        <div
          id={`${id}-panel`}
          className={
            iconOnly
              ? "fixed inset-x-3 bottom-3 z-50 max-h-[80vh] overflow-auto rounded-xl border border-border bg-card p-3 text-sm shadow-xl sm:left-auto sm:right-4 sm:w-96"
              : "mt-2 w-full max-w-xl rounded-xl border border-border bg-card p-3 text-sm shadow-sm"
          }
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-foreground">What is wrong or confusing?</p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-full p-1 text-muted-foreground hover:bg-muted"
              aria-label="Close flag"
            >
              <X className="size-4" />
            </button>
          </div>

          <label htmlFor={`${id}-note`} className="sr-only">
            Note
          </label>
          <textarea
            ref={textareaRef}
            id={`${id}-note`}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={3}
            maxLength={FEEDBACK_LIMITS.note}
            placeholder="e.g. the pinyin is wrong, or I do not understand why this answer is expected"
            className="mt-2 w-full resize-y rounded-lg border border-border bg-background px-2.5 py-2 text-xs leading-relaxed outline-none focus:border-foreground/40"
          />

          <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
            Saved in this browser only. Nothing is uploaded automatically. The report includes the
            prompt, your answer, your note, the unit/item ids, the route, the build and your screen
            width. Copy or download it when you choose to send it.
          </p>

          <div className="mt-2 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => void onCopy()}
              className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-2.5 py-1 text-[11px] font-medium text-background hover:opacity-90"
            >
              <Copy className="size-3.5" />
              Copy report
            </button>
            <button
              type="button"
              onClick={onDownload}
              className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-[11px] hover:bg-muted"
            >
              <Download className="size-3.5" />
              Download .md
            </button>
            <button
              type="button"
              onClick={() => void onLink()}
              className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-[11px] hover:bg-muted"
            >
              <Link2 className="size-3.5" />
              Copy link
            </button>
            <button
              type="button"
              onClick={onSave}
              className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-[11px] hover:bg-muted"
            >
              <Check className="size-3.5" />
              Save
            </button>
            <button
              type="button"
              onClick={() => void onJson()}
              className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-[11px] text-muted-foreground hover:bg-muted"
            >
              JSON
            </button>
          </div>

          <p className="mt-1.5 min-h-4 text-[11px] text-muted-foreground" role="status">
            {message}
          </p>

          {report ? (
            <details className="mt-1">
              <summary className="cursor-pointer text-[11px] text-muted-foreground">
                Preview (id {report.id})
              </summary>
              <pre className="mt-1 max-h-52 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted/50 p-2 text-[10px] leading-relaxed">
                {formatFeedbackReport(report)}
              </pre>
            </details>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
