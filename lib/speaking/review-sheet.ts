/**
 * The two files the learner sends to a teacher.
 *
 * Markdown is for a chat message. HTML is the "open it and press play" version:
 * it points at the committed clip with an absolute URL, prints cleanly, and has
 * one blank row per target character. Neither file is uploaded; both are created
 * in the browser from `SpeakingAttemptRecord` + an optional `TeacherReview`.
 *
 * Schema note: the HTML embeds the same `dao.teacher-review.v1` JSON that
 * `lib/speaking/reviews.ts` documents. That comment is the contract for a future
 * S8 importer; do not rename fields.
 */

import type { SpeakingAttemptRecord } from "./attempts";
import type {
  CharPinyin,
  TeacherReview,
  TeacherWordReview,
  WordJudgement,
} from "./reviews";
import { syllablesFor } from "./reviews";

export const REVIEW_SHEET_SCHEMA = "dao.teacher-review.v1";

const VERDICT_LABEL: Record<SpeakingAttemptRecord["verdict"], string> = {
  understood: "understood",
  close: "partly understood",
  unclear: "not understood",
  silent: "nothing recognised",
  partial: "partly understood",
  empty: "nothing recognised",
};

const JUDGEMENT_LABEL: Record<WordJudgement, string> = {
  clear: "clear",
  unclear: "unclear",
  "not-checked": "",
};

function field(value: string | null): string {
  if (!value) return "—";
  return value.replace(/\r?\n/g, "\\n");
}

function wordsFor(
  attempt: SpeakingAttemptRecord,
  review: TeacherReview | null,
  reader?: CharPinyin,
): TeacherWordReview[] {
  const syllables = syllablesFor(attempt.targetHanzi, attempt.targetPinyin, reader);
  return syllables.map((syllable, index) => {
    const existing =
      review?.words.find((word) => word.char === syllable.char) ?? review?.words[index];
    return {
      char: syllable.char,
      pinyin: existing?.pinyin || syllable.pinyin,
      tone: existing?.tone ?? syllable.tone,
      judgement: existing?.judgement ?? "not-checked",
      note: existing?.note ?? "",
    };
  });
}

/** The chat-pasteable sheet. Blank cells are intentional: the teacher fills them. */
export function formatReviewSheet(
  attempt: SpeakingAttemptRecord,
  review: TeacherReview | null = null,
  reader?: CharPinyin,
): string {
  const words = wordsFor(attempt, review, reader);
  const rows = words.map(
    (word, index) =>
      `| ${index + 1} | ${word.char} | ${field(word.pinyin)} | ${word.tone ?? "—"} | ${JUDGEMENT_LABEL[word.judgement]} | ${field(word.note)} |`,
  );

  return [
    "# Speaking review sheet",
    "",
    `Attempt: ${attempt.id}`,
    `Exchange: ${attempt.exchangeId}`,
    `Unit: HSK ${attempt.band} · ${attempt.unitId}`,
    ...(attempt.sceneTitle ? [`Scene: ${attempt.sceneTitle}`] : []),
    `Recorded: ${attempt.at}`,
    `Source: ${attempt.source === "loop" ? "speaking conversation" : "speaking drill"}`,
    `Typed rehearsal: ${attempt.typed ? "yes (not speaking evidence)" : "no"}`,
    "",
    `Target: ${attempt.targetHanzi}`,
    `Pinyin: ${field(attempt.targetPinyin)}`,
    `English: ${field(attempt.targetEn)}`,
    `Target audio: ${field(attempt.targetAudio)}`,
    "",
    `Learner's attempt (recogniser transcript): ${field(attempt.transcript)}`,
    `App verdict: ${VERDICT_LABEL[attempt.verdict]}`,
    "",
    "## For the teacher",
    "This is a handoff to a person, not an automatic score. Listen to the target clip, then mark each character. Write anything you want the learner to change.",
    "",
    "| # | Character | Pinyin | Tone | Judgement | Note |",
    "|---|---|---|---|---|---|",
    ...(rows.length > 0 ? rows : ["| 1 | — | — | — |  |  |"]),
    "",
    `Overall note: ${field(review?.note ?? null)}`,
    `Teacher: ${field(review?.reviewer ?? null)}`,
    "",
    "---",
    "Generated on the learner's device. Nothing was uploaded. The app did not record the learner's voice; the transcript above is what the browser's recogniser returned.",
    "",
  ].join("\n");
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface ReviewSheetData {
  schema: typeof REVIEW_SHEET_SCHEMA;
  attempt: {
    id: string;
    at: string;
    band: number;
    unitId: string;
    exchangeId: string;
    source: SpeakingAttemptRecord["source"];
    typed: boolean;
    targetHanzi: string;
    targetPinyin: string;
    targetEn: string;
    targetAudio: string | null;
    transcript: string;
    verdict: SpeakingAttemptRecord["verdict"];
  };
  review: TeacherReview | null;
}

/** The machine-readable block embedded in the HTML. */
export function reviewSheetData(
  attempt: SpeakingAttemptRecord,
  review: TeacherReview | null,
): ReviewSheetData {
  return {
    schema: REVIEW_SHEET_SCHEMA,
    attempt: {
      id: attempt.id,
      at: attempt.at,
      band: attempt.band,
      unitId: attempt.unitId,
      exchangeId: attempt.exchangeId,
      source: attempt.source,
      typed: attempt.typed,
      targetHanzi: attempt.targetHanzi,
      targetPinyin: attempt.targetPinyin,
      targetEn: attempt.targetEn,
      targetAudio: attempt.targetAudio,
      transcript: attempt.transcript,
      verdict: attempt.verdict,
    },
    review,
  };
}

export function reviewSheetJson(attempt: SpeakingAttemptRecord, review: TeacherReview | null): string {
  return `${JSON.stringify(reviewSheetData(attempt, review), null, 2)}\n`;
}

/**
 * A self-contained printable page. `audioUrl` should be absolute (the board
 * builds it from `window.location.origin`) so the file keeps working away from
 * the route it was generated on.
 */
export function formatReviewSheetHtml(
  attempt: SpeakingAttemptRecord,
  review: TeacherReview | null = null,
  audioUrl: string | null = null,
  reader?: CharPinyin,
): string {
  const words = wordsFor(attempt, review, reader);
  const rows = words.map(
    (word, index) => `<tr>
      <td class="n">${index + 1}</td>
      <td class="hanzi">${escapeHtml(word.char)}</td>
      <td>${escapeHtml(word.pinyin || "—")}</td>
      <td class="n">${word.tone ?? "—"}</td>
      <td>${escapeHtml(JUDGEMENT_LABEL[word.judgement])}</td>
      <td class="note">${escapeHtml(word.note)}</td>
    </tr>`,
  );
  const audio = audioUrl
    ? `<audio controls preload="none" src="${escapeHtml(audioUrl)}"></audio>
       <p class="small"><a href="${escapeHtml(audioUrl)}">Open the target audio</a></p>`
    : `<p class="warn">No committed recording exists for this line. Ask the learner to play it in the app, or ask them to say it again.</p>`;
  // A JSON script is raw text: escape only the sequence that can close it, not
  // quotes, or the embedded document stops being parseable JSON.
  const embedded = JSON.stringify(reviewSheetData(attempt, review))
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Speaking review — ${escapeHtml(attempt.id)}</title>
<style>
  :root { color-scheme: light; }
  body { font: 15px/1.55 system-ui, -apple-system, "Segoe UI", sans-serif; margin: 0; color: #1b1b1b; background: #fff; }
  main { max-width: 760px; margin: 0 auto; padding: 28px 20px 48px; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  h2 { font-size: 16px; margin: 28px 0 8px; }
  .muted, .small, .warn { color: #555; font-size: 13px; }
  .warn { color: #8a4b00; }
  dl { display: grid; grid-template-columns: 120px 1fr; gap: 4px 12px; margin: 16px 0; }
  dt { color: #666; }
  dd { margin: 0; overflow-wrap: anywhere; }
  .target { font-size: 26px; margin: 8px 0 2px; }
  .card { border: 1px solid #ddd; border-radius: 10px; padding: 16px; margin: 18px 0; }
  audio { width: 100%; margin-top: 6px; }
  table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 13px; }
  th, td { border: 1px solid #ccc; padding: 7px 6px; text-align: left; vertical-align: top; }
  th { background: #f3f3f3; font-weight: 600; }
  td.n { width: 28px; text-align: center; color: #666; }
  td.hanzi { font-size: 20px; width: 64px; }
  td.note { min-width: 130px; }
  .lines { border-bottom: 1px solid #bbb; height: 34px; }
  .privacy { margin-top: 26px; padding-top: 12px; border-top: 1px solid #ddd; color: #555; font-size: 12px; }
  .wrap { overflow-x: auto; }
  @media print { main { padding: 0; } .no-print { display: none; } }
  @media (max-width: 480px) { dl { grid-template-columns: 1fr; } dt { margin-top: 6px; } th, td { font-size: 11px; padding: 5px 4px; } }
</style>
</head>
<body>
<main>
  <h1>Speaking review sheet</h1>
  <p class="muted">A handoff to a person. The app does not score pronunciation.</p>

  <dl>
    <dt>Attempt</dt><dd>${escapeHtml(attempt.id)}</dd>
    <dt>Exchange</dt><dd>${escapeHtml(attempt.exchangeId)}</dd>
    <dt>Unit</dt><dd>HSK ${attempt.band} · ${escapeHtml(attempt.unitId)}</dd>
    ${attempt.sceneTitle ? `<dt>Scene</dt><dd>${escapeHtml(attempt.sceneTitle)}</dd>` : ""}
    <dt>Recorded</dt><dd>${escapeHtml(attempt.at)}</dd>
    <dt>Source</dt><dd>${attempt.source === "loop" ? "speaking conversation" : "speaking drill"}</dd>
    <dt>Typed rehearsal</dt><dd>${attempt.typed ? "yes (not speaking evidence)" : "no"}</dd>
  </dl>

  <section class="card">
    <h2>Target</h2>
    <p class="target">${escapeHtml(attempt.targetHanzi)}</p>
    <p>${escapeHtml(attempt.targetPinyin)}</p>
    <p class="muted">${escapeHtml(attempt.targetEn)}</p>
    ${audio}
  </section>

  <section class="card">
    <h2>The learner's attempt</h2>
    <p><strong>Recogniser transcript:</strong> ${escapeHtml(attempt.transcript || "—")}</p>
    <p class="muted">App verdict: ${VERDICT_LABEL[attempt.verdict]}. This is an intelligibility check, not a pronunciation score.</p>
    <p class="small">The app stores the transcript, not the learner's voice. Ask the learner to play their attempt in the app if you need to hear it.</p>
  </section>

  <h2>For the teacher</h2>
  <p class="muted">Mark each character: clear, unclear, or leave it. Add one thing to change.</p>
  <div class="wrap">
    <table>
      <thead><tr><th>#</th><th>Character</th><th>Pinyin</th><th>Tone</th><th>Judgement</th><th>Note</th></tr></thead>
      <tbody>
        ${rows.join("\n") || `<tr><td class="n">1</td><td class="hanzi">—</td><td>—</td><td class="n">—</td><td></td><td class="note"></td></tr>`}
      </tbody>
    </table>
  </div>

  <h2>Overall note</h2>
  ${review?.note ? `<p>${escapeHtml(review.note)}</p>` : `<div class="lines"></div><div class="lines"></div>`}
  <p class="small">Teacher: ${escapeHtml(review?.reviewer || "________________")}</p>

  <p class="privacy">Generated on the learner's device. Nothing was uploaded. This sheet contains the target line, the recogniser's transcript, the unit ids and any notes typed into the app. The app did not record the learner's voice.</p>
  <script type="application/json" id="dao-teacher-review">${embedded}</script>
</main>
</body>
</html>
`;
}

export function reviewSheetFileName(attempt: SpeakingAttemptRecord): string {
  return `dao-speaking-review-${attempt.id}.html`;
}
