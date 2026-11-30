/**
 * The three export shapes for a feedback report: text, file, and URL fragment.
 *
 * The text is the primary output because the owner's actual path is "paste it
 * into the chat with the person who fixes bugs". Markdown is just structured
 * enough that field boundaries survive a chat box. The URL fragment is a
 * convenience for a short report; it is never offered for a long one.
 */

import { FEEDBACK_LIMITS, cap, parseFeedbackReport, type FeedbackReport } from "./types";

/** A report link above this is almost certainly a paste-the-text job instead. */
export const MAX_FRAGMENT_LENGTH = 6000;

const SURFACE_LABEL: Record<FeedbackReport["surface"], string> = {
  unit: "unit",
  lesson: "lesson",
  drill: "drill",
  reading: "reading item",
  exam: "paper",
  speaking: "speaking exchange",
};

function field(value: string | null): string {
  if (!value) return "—";
  return value.replace(/\r?\n/g, "\\n");
}

/** One compact, copy-pasteable block. Every field is present, even when empty. */
export function formatFeedbackReport(report: FeedbackReport): string {
  return [
    `Dao bug report (schema ${report.schema})`,
    `id: ${report.id}`,
    `when: ${report.at}`,
    `route: ${report.route}`,
    `surface: ${report.surface} (${SURFACE_LABEL[report.surface]})`,
    `surface detail: ${field(report.surfaceDetail)}`,
    `unit: ${field(report.unitId)}`,
    `lesson: ${field(report.lessonId)}`,
    `exercise: ${field(report.exerciseId)}`,
    `reading item: ${field(report.readingItemId)}`,
    `paper: ${field(report.paperId)}`,
    `exchange: ${field(report.exchangeId)}`,
    `prompt: ${field(report.prompt)}`,
    `answer: ${field(report.answer)}`,
    `expected: ${field(report.expected)}`,
    `note: ${field(report.note)}`,
    `build: ${report.build}`,
    `viewport: ${report.viewportWidth}px`,
  ].join("\n");
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(
    value.length + ((4 - (value.length % 4)) % 4),
    "=",
  );
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

/** `report=<base64url json>`, without the leading `#`. */
export function encodeFeedbackFragment(report: FeedbackReport): string {
  const json = JSON.stringify(report);
  return `report=${toBase64Url(new TextEncoder().encode(json))}`;
}

export function decodeFeedbackFragment(fragment: string): FeedbackReport | null {
  const raw = fragment.replace(/^#/, "").replace(/^report=/, "");
  if (!raw || raw.length > MAX_FRAGMENT_LENGTH) return null;
  try {
    const json = new TextDecoder().decode(fromBase64Url(raw));
    return parseFeedbackReport(JSON.parse(json));
  } catch {
    return null;
  }
}

/** A full link against the surface's own route, so it opens where the bug is. */
export function feedbackLink(report: FeedbackReport, origin?: string): string | null {
  const fragment = encodeFeedbackFragment(report);
  if (fragment.length > MAX_FRAGMENT_LENGTH) return null;
  const base =
    origin ??
    (typeof window !== "undefined" ? window.location.origin : "https://dao.example");
  const route = report.route.startsWith("/") ? report.route : `/${report.route}`;
  return `${base.replace(/\/$/, "")}${route}#${fragment}`;
}

/** The JSON file is for a future importer; the text is for a human. */
export function feedbackReportJson(report: FeedbackReport): string {
  return `${JSON.stringify(report, null, 2)}\n`;
}

export function feedbackFileName(report: FeedbackReport): string {
  return `dao-bug-${report.id}.md`;
}

/** Re-exported so surfaces can surface the cap without importing `types`. */
export { FEEDBACK_LIMITS, cap };
