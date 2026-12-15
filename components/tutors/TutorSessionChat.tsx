"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Lightbulb, Send, Volume2, X } from "lucide-react";

import type { GrammarPoint, Unit, Word } from "@/content/schema";
import type { Dialogue } from "@/lib/content/dialogues";
import { loadMemory, saveAttempt } from "@/lib/tutors/local-memory";
import type { LearnerMemory } from "@/lib/tutors/memory";
import type { Tutor } from "@/lib/tutors/roster";
import {
  buildTutorSession,
  gradeResponse,
  summarizeSession,
  type SessionTurn,
  type TutorSession,
} from "@/lib/tutors/session";
import { cn } from "@/lib/utils";

interface AnsweredTurn {
  turnId: string;
  response: string;
  verdict: "correct" | "close" | "wrong";
  feedback: string;
  correctAnswer: string | null;
}

interface TutorSessionChatProps {
  tutor: Tutor;
  unit: Unit;
  words: Word[];
  grammar: GrammarPoint[];
  dialogue: Dialogue | null;
  seed: number;
}

/**
 * A tutor session you can finish in a browser tab.
 *
 * The session is composed on the client so the tutor can read the learner's own
 * attempt history — which is the difference between a chat and a lesson.
 */
export function TutorSessionChat({
 tutor,
 unit,
 words,
 grammar,
 dialogue,
 seed,
}: TutorSessionChatProps) {
 const [runSeed, setRunSeed] = useState(seed);
 const [memoryLevel] = useState(unit.band === 7 ? 7 : unit.band);
 /**
 * The session is composed from this browser's attempt log, which the server
 * cannot read. Building it in the `useState` initialiser therefore made the
 * server's string ("no tone misses logged yet") differ from the client's
 * ("1 logged miss"), and React threw away the server markup (error #418) for
 * every learner with history. Build after mount instead, and say so until it
 * is ready — the skeleton is deterministic, so the first paint agrees.
 */
 const composeSession = useCallback(
 (memory: LearnerMemory, nextSeed: number) =>
 buildTutorSession({
 tutor,
 unit,
 words,
 grammar,
 dialogue,
 memory,
 length: 8,
 seed: nextSeed,
 }),
 [dialogue, grammar, tutor, unit, words],
 );
 const [session, setSession] = useState<TutorSession | null>(null);
 const [index, setIndex] = useState(0);
 const [responses, setResponses] = useState<AnsweredTurn[]>([]);
 const [draft, setDraft] = useState("");
 const [hintIndex, setHintIndex] = useState(0);
 const [finished, setFinished] = useState(false);
 /** Null until an answered turn is written; then whether storage kept it. */
 const [memorySaved, setMemorySaved] = useState<boolean | null>(null);
 const inputRef = useRef<HTMLInputElement>(null);
 const logRef = useRef<HTMLDivElement>(null);
 const turn: SessionTurn | undefined = session?.turns[index];

 useEffect(() => {
 setSession(composeSession(loadMemory("local-learner", memoryLevel), runSeed));
 }, [composeSession, memoryLevel, runSeed]);

 const restart = useCallback(() => {
 setRunSeed(runSeed + 1);
 setIndex(0);
 setResponses([]);
 setDraft("");
 setHintIndex(0);
 setFinished(false);
 setMemorySaved(null);
 }, [runSeed]);
 const speak = useCallback(
 (text: string) => {
 if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
 if (typeof SpeechSynthesisUtterance === "undefined") return;
 const synth = window.speechSynthesis;
 synth.cancel();
 const utterance = new SpeechSynthesisUtterance(text);
 utterance.lang = "zh-CN";
 utterance.rate = tutor.speechRate;
 const voice = synth.getVoices().find((candidate) => candidate.lang.toLowerCase().startsWith("zh"));
 if (voice) utterance.voice = voice;
 synth.speak(utterance);
 },
 [tutor.speechRate],
 );
 const submit = useCallback(
 (event?: React.FormEvent) => {
 event?.preventDefault();
 if (!turn || finished) return;
 const graded = gradeResponse(turn, draft);
 const answered: AnsweredTurn = {
 turnId: turn.id,
 response: draft,
 verdict: graded.verdict,
 feedback: graded.feedback,
 correctAnswer: turn.answer ? `${turn.answer.hanzi} · ${turn.answer.pinyin}` : null,
 };
 if (turn.answer) {
 const write = saveAttempt({
 tutorId: tutor.id,
 hanzi: turn.answer.hanzi,
 pinyin: turn.answer.pinyin,
 tones: turn.answer.tones,
 correct: graded.correct,
 });
 setMemorySaved(write.saved);
 }
 setResponses((current) => [...current, answered]);
 setDraft("");
 setHintIndex(0);
 if (session && index + 1 >= session.turns.length) {
 setFinished(true);
 } else {
 setIndex(index + 1);
 }
 },
 [draft, finished, index, session, turn, tutor.id],
 );
 const result = useMemo(
 () =>
 session
 ? summarizeSession(
 session,
 responses.map((entry) => ({ turnId: entry.turnId, response: entry.response })),
 )
 : null,
 [responses, session],
 );
 useEffect(() => {
 logRef.current?.scrollTo?.({ top: logRef.current.scrollHeight, behavior: "smooth" });
 }, [responses.length, index]);
 useEffect(() => {
 inputRef.current?.focus();
 }, [index, finished, session]);
 useEffect(() => {
 return () => {
 if (typeof window !== "undefined" && "speechSynthesis" in window) {
 window.speechSynthesis.cancel();
 }
 };
 }, []);
 const progress =
 session === null || session.turns.length === 0
 ? 1
 : Math.min(1, (index + (finished ? 1 : 0)) / session.turns.length);

 // Deterministic first paint: the personal session arrives in an effect, so
 // the server and the client agree on this skeleton before it does.
 if (session === null) {
 return (
 <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
 <header className="space-y-2">
 <div className="flex flex-wrap items-center justify-between gap-2">
 <p className="text-xs font-semibold uppercase tracking-wide text-primary">
 Session with {tutor.displayName}
 </p>
 <Link
 href="/tutors"
 className="text-sm text-muted-foreground underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
 >
 Leave session
 </Link>
 </div>
 <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
 <span lang="zh-Hans">{tutor.name.hanzi}</span>{" "}
 <span className="text-base font-normal text-muted-foreground">{tutor.name.pinyin}</span>
 </h1>
 <p className="text-sm text-muted-foreground">
 Unit {unit.index} · {unit.title}
 </p>
 </header>
 <p role="status" className="mt-6 text-sm text-muted-foreground">
              Reading your saved answers to plan this session…
 </p>
 </div>
 );
 }

 return (
 <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
 <header className="space-y-2">
 <div className="flex flex-wrap items-center justify-between gap-2">
 <p className="text-xs font-semibold uppercase tracking-wide text-primary">
 Session with {tutor.displayName}
 </p>
 <Link
 href="/tutors"
 className="text-sm text-muted-foreground underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
 >
 Leave session
 </Link>
 </div>
 <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
 <span lang="zh-Hans">{tutor.name.hanzi}</span>{" "}
 <span className="text-base font-normal text-muted-foreground">{tutor.name.pinyin}</span>
 </h1>
 <p className="text-sm text-muted-foreground">
 Unit {unit.index} · {unit.title} · working on {session.focus}
 </p>
 </header>
 <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-secondary" aria-hidden="true">
 <div className="h-full bg-primary transition-[width]" style={{ width: `${progress * 100}%` }} />
 </div>
 <p className="sr-only" aria-live="polite">
 Turn {Math.min(index + 1, session.turns.length)} of {session.turns.length}
 </p>
 <div
 ref={logRef}
 className="mt-6 max-h-[60vh] space-y-4 overflow-y-auto pr-1"
 aria-label="Session transcript"
 >
 <TutorBubble tutor={tutor} text={session.opening} onSpeak={null} />
 {responses.map((entry) => {
 const askedTurn = session.turns.find((candidate) => candidate.id === entry.turnId);
 return (
 <div key={entry.turnId} className="space-y-2">
 {askedTurn ? (
 <TutorBubble
 tutor={tutor}
 text={askedTurn.prompt}
 translation={askedTurn.promptEn}
 onSpeak={askedTurn.speakZh ? () => speak(askedTurn.speakZh as string) : null}
 />
 ) : null}
 <div className="flex justify-end">
 <p className="max-w-[85%] rounded-panel rounded-br-chip bg-primary px-4 py-2 text-sm text-primary-foreground">
 {entry.response || <span className="italic opacity-80">(no answer)</span>}
 </p>
 </div>
 <div
 className={cn(
 "rounded-panel border px-3 py-2 text-sm",
 entry.verdict === "correct"
 ? "border-success/40 bg-success/10 text-success"
 : entry.verdict === "close"
 ? "border-warning/40 bg-warning/10 text-warning"
 : "border-danger/40 bg-danger/10 text-danger",
 )}
 >
 <p>{entry.feedback}</p>
 {!entry.verdict.startsWith("correct") && entry.correctAnswer ? (
 <p className="mt-1 text-xs opacity-80">Answer: {entry.correctAnswer}</p>
 ) : null}
 </div>
 </div>
 );
 })}
 {!finished && turn ? (
 <TutorBubble
 tutor={tutor}
 text={turn.prompt}
 translation={turn.promptEn}
 onSpeak={turn.speakZh ? () => speak(turn.speakZh as string) : null}
 />
 ) : null}
 </div>
 {finished && result ? (
 <section
 aria-labelledby="session-report"
 className="mt-6 rounded-panel border border-border bg-card p-5"
 >
 <h2 id="session-report" className="text-lg font-semibold">
 Session report
 </h2>
 <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
 {[
 ["Answered", String(result.asked)],
 ["Correct", String(result.correct)],
 ["Right tones, wrong mark", String(result.close)],
 ["Missed", String(result.wrong)],
 ].map(([label, value]) => (
 <div key={label} className="rounded-chip border border-border p-3">
 <dt className="text-xs text-muted-foreground">{label}</dt>
 <dd className="mt-1 text-lg font-semibold tabular-nums">{value}</dd>
 </div>
 ))}
 </dl>
 {memorySaved !== null ? (
 <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
 {memorySaved
 ? "Your answers are kept in this browser, so the next session can revisit them. Nothing was uploaded."
 : "This browser refused to keep the session — storage is full or blocked. Your answers stay on this screen, but the next session will not revisit them."}
 </p>
 ) : null}
 <p className="mt-3 text-sm leading-relaxed">
 <span className="font-medium">{tutor.displayName}: </span>
 <span lang="zh-Hans">{result.verdict}</span>
 </p>
 {result.toneNotes.length > 0 ? (
 <div className="mt-3">
 <h3 className="text-sm font-semibold">Tone notes</h3>
 <ul className="mt-1 space-y-1 text-sm text-muted-foreground">
 {result.toneNotes.slice(0, 4).map((note) => (
 <li key={note}>{note}</li>
 ))}
 </ul>
 </div>
 ) : null}
 {result.missedWords.length > 0 ? (
 <p className="mt-3 text-sm text-muted-foreground">
 Re-drill these before the next session:{" "}
 <span lang="zh-Hans" className="font-medium text-foreground">
 {result.missedWords.join("、")}
 </span>
 </p>
 ) : null}
 <div className="mt-4 flex flex-wrap gap-2">
 <button
 type="button"
 onClick={restart}
 className="inline-flex items-center gap-1.5 rounded-chip bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
 >
 Run another session
 <ArrowRight className="h-4 w-4" aria-hidden="true" />
 </button>
 <Link
 href={`/hsk/unit/${unit.id}`}
 className="inline-flex items-center rounded-chip border border-border px-3.5 py-2 text-sm font-medium transition-colors hover:bg-accent"
 >
 Open the unit
 </Link>
 </div>
 </section>
 ) : (
 <form onSubmit={submit} className="mt-6 space-y-3">
 {turn && turn.hints.length > 0 && hintIndex > 0 ? (
 <ul className="space-y-1 rounded-chip border border-border bg-muted/40 px-3 py-2 text-sm">
 {turn.hints.slice(0, hintIndex).map((hint) => (
 <li key={hint} className="text-muted-foreground">
 {hint}
 </li>
 ))}
 </ul>
 ) : null}
 <div className="flex items-center gap-2">
 <label htmlFor="tutor-answer" className="sr-only">
 Your answer in Mandarin
 </label>
 <input
 id="tutor-answer"
 ref={inputRef}
 value={draft}
 onChange={(event) => setDraft(event.target.value)}
 placeholder="Type hanzi or pinyin (ni3 hao3)"
 autoComplete="off"
 autoCapitalize="off"
 autoCorrect="off"
 spellCheck={false}
 lang="zh-CN"
 className="min-w-0 flex-1 rounded-chip border border-border bg-background px-3 py-2 text-base outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/40"
 />
        <button
          type="submit"
          // Below `sm` the text label is hidden, so the button needs a name of
          // its own: a Send icon with aria-hidden is not one.
          aria-label="Send answer"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-chip bg-primary px-3 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">Answer</span>
        </button>
 </div>
 <div className="flex flex-wrap items-center gap-2">
 {turn && turn.hints.length > 0 ? (
 <button
 type="button"
 onClick={() => setHintIndex((current) => Math.min(current + 1, turn.hints.length))}
 disabled={hintIndex >= (turn?.hints.length ?? 0)}
 className="inline-flex items-center gap-1.5 rounded-chip border border-border px-2.5 py-1 text-xs font-medium transition-colors hover:bg-accent disabled:opacity-40"
 >
 <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
 Hint
 {turn ? ` (${hintIndex}/${turn.hints.length})` : ""}
 </button>
 ) : null}
 {turn?.speakZh ? (
 <button
 type="button"
 onClick={() => speak(turn.speakZh as string)}
 className="inline-flex items-center gap-1.5 rounded-chip border border-border px-2.5 py-1 text-xs font-medium transition-colors hover:bg-accent"
 >
 <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
 Hear it
 </button>
 ) : null}
 <button
 type="button"
 onClick={() => {
 setFinished(true);
 }}
 className="inline-flex items-center gap-1.5 rounded-chip border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent"
 >
 <X className="h-3.5 w-3.5" aria-hidden="true" />
 End session
 </button>
 <p className="text-xs text-muted-foreground">
 Enter answers. Pinyin with numbers is fine.
 </p>
 </div>
 </form>
 )}
 </div>
 );
}
function TutorBubble({
 tutor,
 text,
 translation,
 onSpeak,
}: {
 tutor: Tutor;
 text: string;
 /** English version of the prompt, so a beginner is never staring at Chinese alone. */
 translation?: string | null;
 onSpeak: (() => void) | null;
}) {
 return (
 <div className="flex items-start gap-2.5">
 <span
 aria-hidden="true"
 className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold"
 style={{
 backgroundColor: `hsl(${tutor.avatar.hue}, 65%, 93%)`,
 color: `hsl(${tutor.avatar.hue}, 55%, 26%)`,
 }}
 >
 {tutor.avatar.initial}
 </span>
 <div className="max-w-[85%] rounded-panel rounded-bl-chip border border-border bg-card px-4 py-2">
 <p lang="zh-Hans" className="text-base leading-relaxed">
 {text}
 </p>
 {translation ? (
 <p lang="en" className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
 {translation}
 </p>
 ) : null}
 {onSpeak ? (
 <button
 type="button"
 onClick={onSpeak}
 className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
 >
 <Volume2 className="h-3 w-3" aria-hidden="true" />
 Play
 </button>
 ) : null}
 </div>
 </div>
 );
}
