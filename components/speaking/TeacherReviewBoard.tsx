"use client";

/**
 * The learner-side half of the teacher handoff.
 *
 * Pick a recorded attempt, play the committed target, export a sheet, send it
 * to a person, then type that person's comments back onto the same attempt.
 * There is no inbox and no upload; the only automatic thing here is local
 * storage, and the copy says so at the point of export.
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Copy, Download, Save } from "lucide-react";

import { copyText, downloadText } from "@/lib/feedback/export";
import { loadPinyinReader, type PinyinReader } from "@/lib/i18n/pinyin-reader";
import { readSpeakingAttempts, type SpeakingAttemptRecord } from "@/lib/speaking/attempts";
import {
  createTeacherReview,
  initialWordReviews,
  readTeacherReview,
  saveTeacherReview,
  syllablesFor,
  type TeacherReview,
  type WordJudgement,
} from "@/lib/speaking/reviews";
import {
  formatReviewSheet,
  formatReviewSheetHtml,
  reviewSheetFileName,
} from "@/lib/speaking/review-sheet";

type WordState = { judgement: WordJudgement; note: string };

const PRIMARY =
  "inline-flex items-center justify-center gap-1.5 rounded-chip bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90";
const SECONDARY =
  "inline-flex items-center justify-center gap-1.5 rounded-chip border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-secondary";

function when(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString("en-US");
}

function verdictLabel(verdict: SpeakingAttemptRecord["verdict"]): string {
  if (verdict === "understood") return "understood";
  if (verdict === "partial" || verdict === "close") return "partly understood";
  if (verdict === "unclear") return "not understood";
  return "nothing recognised";
}

export function TeacherReviewBoard() {
  const [attempts, setAttempts] = useState<SpeakingAttemptRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [existing, setExisting] = useState<TeacherReview | null>(null);
  const [reviewer, setReviewer] = useState("");
  const [note, setNote] = useState("");
  const [wordState, setWordState] = useState<Record<number, WordState>>({});
  const [status, setStatus] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [reader, setReader] = useState<PinyinReader | null>(null);

  const selected = useMemo(
    () => attempts.find((attempt) => attempt.id === selectedId) ?? null,
    [attempts, selectedId],
  );
  const syllables = useMemo(
    () =>
      selected
        ? syllablesFor(selected.targetHanzi, selected.targetPinyin, reader ?? undefined)
        : [],
    [selected, reader],
  );

  useEffect(() => {
    let alive = true;
    void loadPinyinReader().then((loadedReader) => {
      if (alive) setReader(() => loadedReader);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const list = readSpeakingAttempts();
    setAttempts(list);
    setSelectedId((current) => current ?? list[0]?.id ?? null);
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!selected) {
      setExisting(null);
      return;
    }
    const review = readTeacherReview(selected.id);
    const rows = initialWordReviews(
      syllablesFor(selected.targetHanzi, selected.targetPinyin),
      review,
    );
    setExisting(review);
    setReviewer(review?.reviewer ?? "");
    setNote(review?.note ?? "");
    setWordState(
      Object.fromEntries(
        rows.map((row, index) => [index, { judgement: row.judgement, note: row.note }]),
      ),
    );
    setStatus("");
  }, [selected?.id]); // eslint-disable-line react-hooks/exhaustive-deps -- one attempt, one form

  function buildReview(attempt: SpeakingAttemptRecord): TeacherReview {
    const base =
      existing ??
      createTeacherReview(attempt, { reviewer, note, words: [] });
    return {
      ...base,
      reviewer: reviewer.trim(),
      note: note.trim(),
      at: new Date().toISOString(),
      words: syllables.map((syllable, index) => ({
        char: syllable.char,
        pinyin: syllable.pinyin,
        tone: syllable.tone,
        judgement: wordState[index]?.judgement ?? "not-checked",
        note: wordState[index]?.note.trim() ?? "",
      })),
    };
  }

  function persist(): TeacherReview | null {
    if (!selected) return null;
    const draft = buildReview(selected);
    saveTeacherReview(draft);
    const stored = readTeacherReview(selected.id) ?? draft;
    setExisting(stored);
    return stored;
  }

  function onSave() {
    const saved = persist();
    if (!saved) return;
    setStatus("Saved to this attempt. It will still be here after a reload.");
  }

  async function onCopy() {
    if (!selected) return;
    const review = persist();
    if (!review) return;
    const copied = await copyText(formatReviewSheet(selected, review, reader ?? undefined));
    setStatus(
      copied
        ? "Sheet copied. Paste it into a message to your teacher."
        : "Copy failed — download the sheet instead.",
    );
  }

  function onDownload() {
    if (!selected) return;
    const review = persist();
    if (!review) return;
    const audioUrl =
      selected.targetAudio && typeof window !== "undefined"
        ? new URL(selected.targetAudio, window.location.origin).href
        : null;
    downloadText(
      reviewSheetFileName(selected),
      formatReviewSheetHtml(selected, review, audioUrl, reader ?? undefined),
      "text/html;charset=utf-8",
    );
    setStatus("Sheet downloaded as an HTML file. Send it when you choose.");
  }

  if (!loaded) {
    return (
      <p className="rounded-chip border border-border bg-card p-4 text-sm text-muted-foreground">
        Reading the attempts saved in this browser…
      </p>
    );
  }

  if (attempts.length === 0) {
    return (
      <div className="rounded-panel border border-border bg-card p-5 text-sm">
        <p className="font-medium">No spoken attempts are saved yet.</p>
        <p className="mt-1 text-muted-foreground">
          Do one exchange in the speaking conversation or one line in the speaking drill. The
          attempt is saved in this browser as soon as the recogniser returns a transcript.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/speaking" className={PRIMARY}>
            Open the speaking loop
          </Link>
          <Link href="/drills/speaking" className={SECONDARY}>
            Open the speaking drill
          </Link>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
          Nothing here is uploaded. A teacher sheet is a file you send yourself; the comments you
          type back into this page stay in this browser.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-panel border border-border bg-card p-4 text-sm">
        <p className="font-medium">A person reviews this, not a model.</p>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          Choose an attempt, download or copy the sheet, and send it to your teacher. When they send
          their comments back, type them onto the same attempt below. Saving replaces the previous
          note for that attempt and nothing is uploaded.
        </p>
      </div>

      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <section className="min-w-0 rounded-panel border border-border bg-card">
          <div className="border-b border-border px-4 py-3">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Saved attempts · {attempts.length}
            </p>
          </div>
          <ul className="max-h-[32rem] space-y-1 overflow-auto p-2">
            {attempts.map((attempt) => {
              const active = attempt.id === selectedId;
              return (
                <li key={attempt.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(attempt.id)}
                    aria-pressed={active}
                    className={`w-full rounded-lg border px-3 py-2 text-left transition-colors ${
                      active
                        ? "border-foreground/30 bg-secondary"
                        : "border-transparent hover:bg-muted"
                    }`}
                  >
                    <span lang="zh-CN" className="block text-base leading-relaxed">
                      {attempt.targetHanzi}
                    </span>
                    <span className="block truncate text-[11px] text-muted-foreground">
                      {attempt.targetPinyin || "—"}
                    </span>
                    <span className="mt-1 block text-[11px] text-muted-foreground">
                      HSK {attempt.band} · {attempt.source === "loop" ? "conversation" : "drill"} ·{" "}
                      {verdictLabel(attempt.verdict)}
                    </span>
                    <span className="block text-[10px] text-muted-foreground">
                      {when(attempt.at)}
                      {attempt.typed ? " · typed" : ""}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        {selected ? (
          <section className="min-w-0 space-y-4 rounded-panel border border-border bg-card p-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Target · HSK {selected.band} · {selected.unitId}
              </p>
              <p lang="zh-CN" className="mt-1 text-2xl leading-loose">
                {selected.targetHanzi}
              </p>
              <p className="text-sm text-muted-foreground">{selected.targetPinyin}</p>
              <p className="text-sm text-muted-foreground">{selected.targetEn}</p>
              {selected.sceneTitle && (
                <p className="mt-1 text-xs text-muted-foreground">Scene: {selected.sceneTitle}</p>
              )}
              <p className="mt-1 text-[11px] text-muted-foreground">
                Attempt {selected.id} · {when(selected.at)} ·{" "}
                {selected.source === "loop" ? "speaking conversation" : "speaking drill"}
                {selected.typed ? " · typed rehearsal" : ""}
              </p>
            </div>

            <div className="rounded-lg border border-border bg-background p-3">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Target audio
              </p>
              {selected.targetAudio ? (
                <audio
                  controls
                  preload="none"
                  src={selected.targetAudio}
                  className="mt-1 h-9 w-full"
                />
              ) : (
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  No committed recording exists for this line yet. The sheet will say so instead of
                  substituting a browser voice.
                </p>
              )}
            </div>

            <div className="rounded-lg border border-border bg-background p-3">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                What the recogniser heard
              </p>
              <p lang="zh-CN" className="mt-1 text-lg leading-relaxed">
                {selected.transcript || "—"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                App verdict: {verdictLabel(selected.verdict)}. This is an intelligibility check, not
                a pronunciation score. The app stored the transcript, not your voice.
              </p>
            </div>

            <div className="rounded-lg border border-border bg-background p-3">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Send to your teacher
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                This sheet stays on this device until you send it. It contains the target line, the
                committed audio link, the recogniser&apos;s transcript and the notes you type. The
                app did not record your voice and does not upload anything.
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button type="button" onClick={() => void onCopy()} className={PRIMARY}>
                  <Copy className="size-3.5" />
                  Copy sheet
                </button>
                <button type="button" onClick={onDownload} className={SECONDARY}>
                  <Download className="size-3.5" />
                  Download .html
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-border bg-background p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Teacher&apos;s judgement
                </p>
                {existing && (
                  <p className="text-[11px] text-muted-foreground">
                    Saved review from {when(existing.at)}. Saving replaces it.
                  </p>
                )}
              </div>

              <div className="mt-2 space-y-2">
                {syllables.map((syllable, index) => (
                  <div key={`${syllable.char}-${index}`} className="rounded-lg border border-border p-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span lang="zh-CN" className="text-xl">
                        {syllable.char}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {syllable.pinyin || "—"}
                        {syllable.tone ? ` · tone ${syllable.tone}` : ""}
                      </span>
                      <label className="ml-auto flex items-center gap-1 text-xs text-muted-foreground">
                        <span className="sr-only">Judgement for {syllable.char}</span>
                        <select
                          value={wordState[index]?.judgement ?? "not-checked"}
                          onChange={(event) =>
                            setWordState((previous) => ({
                              ...previous,
                              [index]: {
                                judgement: event.target.value as WordJudgement,
                                note: previous[index]?.note ?? "",
                              },
                            }))
                          }
                          className="min-w-0 rounded-chip border border-border bg-background px-2 py-1 text-xs"
                        >
                          <option value="not-checked">not checked</option>
                          <option value="clear">clear</option>
                          <option value="unclear">unclear</option>
                        </select>
                      </label>
                    </div>
                    <input
                      value={wordState[index]?.note ?? ""}
                      onChange={(event) =>
                        setWordState((previous) => ({
                          ...previous,
                          [index]: {
                            judgement: previous[index]?.judgement ?? "not-checked",
                            note: event.target.value,
                          },
                        }))
                      }
                      maxLength={200}
                      placeholder="e.g. third tone is flat"
                      aria-label={`Note for ${syllable.char}`}
                      className="mt-1 w-full rounded-chip border border-border bg-background px-2 py-1 text-xs"
                    />
                  </div>
                ))}
              </div>

              <label className="mt-3 block text-xs text-muted-foreground" htmlFor="review-note">
                Overall note
              </label>
              <textarea
                id="review-note"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                rows={3}
                maxLength={1200}
                placeholder="What should I change next time?"
                className="mt-1 w-full resize-y rounded-chip border border-border bg-background px-2.5 py-2 text-xs"
              />

              <label className="mt-2 block text-xs text-muted-foreground" htmlFor="reviewer">
                Teacher
              </label>
              <input
                id="reviewer"
                value={reviewer}
                onChange={(event) => setReviewer(event.target.value)}
                maxLength={80}
                placeholder="Their name (optional)"
                className="mt-1 w-full rounded-chip border border-border bg-background px-2.5 py-2 text-xs"
              />

              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button type="button" onClick={onSave} className={PRIMARY}>
                  <Save className="size-3.5" />
                  Save to this attempt
                </button>
                <p className="text-[11px] text-muted-foreground" role="status">
                  {status}
                </p>
              </div>
            </div>

            <p className="text-[11px] leading-relaxed text-muted-foreground">
              One review is kept per attempt. A different exchange has a different attempt id, so a
              note cannot drift onto the wrong line. The record is stored under{" "}
              <code className="rounded bg-muted px-1">dao.speaking.reviews.v1</code>.
            </p>
          </section>
        ) : null}
      </div>
    </div>
  );
}
