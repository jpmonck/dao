/**
 * What a second device needs, and nothing else.
 *
 * S7's promise is "a local learner signs in and keeps every card and milestone;
 * a device switch loses nothing". The browser already holds all of it — the
 * evidence log in `lib/atlas/evidence.ts`, the cards in `lib/review/local.ts` —
 * and both stores are append-and-resolve rather than authoritative. That makes
 * syncing a *merge* problem, not an *upload* problem, and merges are where
 * progress quietly disappears:
 *
 *  - Last-write-wins deletes work. A phone that has been offline for a week
 *    pushes on Tuesday and overwrites the laptop's Monday answer to a card the
 *    phone has not seen since before it was due. The rule here is: the more
 *    recent *work* wins, and a record never replaces a strictly newer one.
 *  - Uploading the whole log every time duplicates history. The server keeps one
 *    row per milestone, so the payload is the resolved position — what the
 *    learner has actually demonstrated — and the browser keeps the working.
 *  - Syncing on load races the stores. Every function here is pure and takes
 *    the records it was given, so the caller can read its own stores once and
 *    hand them over, rather than each step re-reading a store that another
 *    step has just changed.
 *
 * The practice log is the exception that proves the rule: it is append-only, so
 * its merge is a set union rather than a conflict rule. There is no "newer work"
 * to prefer because nothing is ever replaced — an answer is a fact that
 * happened. Union is the one merge that cannot lose work by being run twice, out
 * of order, or from two devices at once.
 *
 * Nothing in this file talks to the network or to a database. `POST /api/sync`
 * applies the same rules in SQL, and `scripts/db/schema-check.ts` asserts the
 * SQL agrees with these — a merge rule that exists twice must be tested twice.
 */

import {
  resolveEvidence,
  type EvidenceRecord,
} from "@/lib/atlas/evidence";
import type { PracticeAttempt } from "@/lib/drills/local-log";
import type { LocalReviewCard } from "@/lib/review/local";
import { itemKindFor } from "@/lib/review/session";

/** A milestone's resolved position, as the server stores it. */
export interface EvidencePush {
  milestoneId: string;
  status: EvidenceRecord["status"];
  source: EvidenceRecord["source"];
  measurement: string;
  /** ISO timestamp of when the work happened, not when it was sent. */
  measuredAt: string;
}

export interface CardPush {
  wordId: string;
  itemKind: "word" | "character";
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  lastReview: string | null;
  due: string;
  state: string;
}

/** The payload of `POST /api/sync`. */
export interface SyncPayload {
  evidence: EvidencePush[];
  cards: CardPush[];
  attempts: AttemptPush[];
}

/** What the server returns: its own resolved evidence, for the browser to merge. */
export interface SyncPull {
  evidence: EvidencePush[];
}

/**
 * A card the server holds, with the word snapshot needed to rebuild it.
 *
 * The push shape deliberately carries no hanzi: the server knows the syllabus,
 * and sending the text every time would let a stale browser rewrite a word. The
 * pull shape is the opposite — a new device has no snapshot for a card it has
 * never seen, so the server supplies it. Without this, a device switch restored
 * every milestone and lost every review interval, which is most of what a
 * learner has actually done.
 */
export interface CardPull extends CardPush {
  hanzi: string;
  pinyin: string;
  gloss: string;
  band: number;
  unitId: string;
}

/** A row of `hsk_item_progress`, as PostgREST returns it. */
export interface CardRow {
  item_id: string;
  item_kind: string;
  stability: number | null;
  difficulty: number | null;
  reps: number | null;
  lapses: number | null;
  last_review: string | null;
  due: string;
  state: string | null;
}

/**
 * A stored row plus the syllabus word it grades, as the pull shape.
 *
 * The snapshot is read from the syllabus on the server, never from the client's
 * push, so a stale browser cannot rewrite a word. A row whose word has left the
 * syllabus returns null: there is nothing to show and nothing to grade.
 */
export function cardRowToPull(
  row: CardRow,
  word: { id: string; hanzi: string; pinyin: string; meanings: string[]; band: number; unitId?: string } | null,
): CardPull | null {
  if (!word || !row.due) return null;
  return {
    wordId: word.id,
    itemKind: row.item_kind === "character" ? "character" : "word",
    hanzi: word.hanzi,
    pinyin: word.pinyin,
    gloss: word.meanings[0] ?? "",
    band: word.band,
    unitId: word.unitId ?? "",
    stability: Math.max(0, Number(row.stability ?? 0)),
    difficulty: Math.max(0, Number(row.difficulty ?? 0)),
    reps: Math.max(0, Math.round(Number(row.reps ?? 0))),
    lapses: Math.max(0, Math.round(Number(row.lapses ?? 0))),
    lastReview: row.last_review ? new Date(row.last_review).toISOString() : null,
    due: new Date(row.due).toISOString(),
    state: row.state ?? "new",
  };
}

export interface CardMerge {
  cards: LocalReviewCard[];
  /** Cards the browser had never seen. */
  added: number;
  /** Cards whose scheduling the server's copy replaced. */
  updated: number;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function reviewedAt(card: { lastReview: string | Date | null }): number {
  if (!card.lastReview) return Number.NEGATIVE_INFINITY;
  const at =
    card.lastReview instanceof Date ? card.lastReview.getTime() : Date.parse(card.lastReview);
  return Number.isNaN(at) ? Number.NEGATIVE_INFINITY : at;
}

/**
 * Fold the server's cards into the browser's deck.
 *
 * The same rule as evidence: the more recent *work* wins, and a server copy
 * never replaces a strictly newer local answer. A card with no review on either
 * side carries no work, so the browser's copy is kept rather than swapped for an
 * identical one.
 *
 * `scheduledDays` is rebuilt from the two timestamps the server does store — the
 * due date and the last review — because the interval shown to the learner is
 * the only thing it feeds. `elapsedDays` is recomputed by the scheduler from
 * `lastReview` on the next grade, so the zero it arrives with is never read.
 */
export function mergeCards(
  local: ReadonlyArray<LocalReviewCard>,
  remote: ReadonlyArray<CardPull>,
): CardMerge {
  const byId = new Map<string, number>();
  const cards = local.slice();
  cards.forEach((entry, index) => byId.set(entry.wordId, index));

  let added = 0;
  let updated = 0;

  for (const entry of remote) {
    const existingIndex = byId.get(entry.wordId);
    if (existingIndex === undefined) {
      cards.push({
        wordId: entry.wordId,
        hanzi: entry.hanzi,
        pinyin: entry.pinyin,
        gloss: entry.gloss,
        band: entry.band,
        unitId: entry.unitId,
        card: {
          due: new Date(entry.due),
          stability: entry.stability,
          difficulty: entry.difficulty,
          elapsedDays: 0,
          scheduledDays: Math.max(
            0,
            Math.round((Date.parse(entry.due) - Date.parse(entry.lastReview ?? entry.due)) / MS_PER_DAY),
          ),
          reps: entry.reps,
          lapses: entry.lapses,
          state: entry.state as LocalReviewCard["card"]["state"],
          lastReview: entry.lastReview ? new Date(entry.lastReview) : null,
        },
      });
      byId.set(entry.wordId, cards.length - 1);
      added += 1;
      continue;
    }

    const current = cards[existingIndex];
    if (reviewedAt(entry) <= reviewedAt(current.card)) continue;

    cards[existingIndex] = {
      ...current,
      card: {
        due: new Date(entry.due),
        stability: entry.stability,
        difficulty: entry.difficulty,
        elapsedDays: 0,
        scheduledDays: Math.max(
          0,
          Math.round((Date.parse(entry.due) - Date.parse(entry.lastReview ?? entry.due)) / MS_PER_DAY),
        ),
        reps: entry.reps,
        lapses: entry.lapses,
        state: entry.state as LocalReviewCard["card"]["state"],
        lastReview: entry.lastReview ? new Date(entry.lastReview) : null,
      },
    };
    updated += 1;
  }

  return { cards, added, updated };
}

/**
 * The milestones worth sending: one per milestone, the latest record.
 *
 * Sending every record would work — the server's upsert keeps the newest — but
 * it grows with the log, and the log is capped at 500. One per milestone is
 * bounded by the atlas, which is 44.
 */
export function evidenceToPush(records: ReadonlyArray<EvidenceRecord>): EvidencePush[] {
  const resolved = resolveEvidence(records);
  return [...resolved.values()]
    .map((record) => ({
      milestoneId: record.milestoneId,
      status: record.status,
      source: record.source,
      measurement: record.measurement,
      // Canonical ISO, the same form `parseEvidencePush` produces, so a record
      // that is pushed and read back is equal to itself.
      measuredAt: new Date(record.at).toISOString(),
    }))
    .sort((left, right) => left.milestoneId.localeCompare(right.milestoneId));
}

function itemKindOf(card: LocalReviewCard): "word" | "character" {
  // One rule, shared with the review feature, so a card cannot be a `word` here
  // and a `character` there and produce two rows for the same item.
  return itemKindFor(card);
}

/**
 * The cards worth sending.
 *
 * A card that has never been reviewed has nothing the server does not already
 * know (it can seed the same word itself), so it is skipped: sending it would
 * make a brand-new device upload an empty deck. Reviewed cards carry the
 * scheduling state that a second device cannot reconstruct.
 */
export function cardsToPush(cards: ReadonlyArray<LocalReviewCard>): CardPush[] {
  return cards
    .filter((card) => card.card.lastReview !== null)
    .map((card) => ({
      wordId: card.wordId,
      itemKind: itemKindOf(card),
      stability: card.card.stability,
      difficulty: card.card.difficulty,
      reps: card.card.reps,
      lapses: card.card.lapses,
      lastReview: card.card.lastReview ? card.card.lastReview.toISOString() : null,
      due: card.card.due.toISOString(),
      state: card.card.state,
    }))
    .sort((left, right) => left.wordId.localeCompare(right.wordId));
}

/**
 * Fold the server's evidence into this browser's log.
 *
 * The browser is the record; the server is the copy. So a record is added when
 * the browser has never heard of the milestone *or* the server's record is
 * strictly newer. A stale server copy is not added, because `resolveEvidence`
 * would ignore it anyway and the log would grow for nothing. `recordEvidence`
 * is not called here — this returns what to add, so the caller writes once.
 */
export function evidenceToPull(
  local: ReadonlyArray<EvidenceRecord>,
  remote: ReadonlyArray<EvidencePush>,
): EvidencePush[] {
  const resolved = resolveEvidence(local);
  const additions: EvidencePush[] = [];
  for (const record of remote) {
    const existing = resolved.get(record.milestoneId);
    if (!existing) {
      additions.push(record);
      continue;
    }
    if (Date.parse(record.measuredAt) > Date.parse(existing.at)) additions.push(record);
  }
  return additions;
}

/**
 * A payload that is safe to send.
 *
 * Bounded, because the route caps the body before parsing it and a 500-record
 * log should not become a 500-record request on every page load. Evidence is at
 * most one entry per milestone; cards are capped at the deck size the app's own
 * review queue works with.
 */
export const MAX_EVIDENCE_PER_SYNC = 64;
export const MAX_CARDS_PER_SYNC = 400;

export function buildSyncPayload(
  evidence: ReadonlyArray<EvidenceRecord>,
  cards: ReadonlyArray<LocalReviewCard>,
  log: ReadonlyArray<PracticeAttempt> = [],
): SyncPayload {
  return {
    evidence: evidenceToPush(evidence).slice(0, MAX_EVIDENCE_PER_SYNC),
    cards: cardsToPush(cards).slice(0, MAX_CARDS_PER_SYNC),
    attempts: attemptsToPush(log).slice(0, MAX_ATTEMPTS_PER_PUSH),
  };
}

// ---------------------------------------------------------------------------
// The practice log
// ---------------------------------------------------------------------------

/** A practice row as the server stores it: the four columns, plus the rest. */
export interface AttemptPush {
  fingerprint: string;
  at: string;
  kind: PracticeAttempt["kind"];
  band: number;
  correct: boolean;
  /** Everything that is not a column, already validated by `parseAttempt`. */
  payload: Record<string, unknown>;
}

/** The four fields that identify a row; everything else is describing it. */
const ATTEMPT_KEYS: ReadonlyArray<keyof PracticeAttempt> = ["tones", "point", "exerciseId", "mode", "audio", "characters", "charactersCorrect", "rank", "passageChars", "elapsedMs", "talker", "syllables", "syllablesCounted"];

/**
 * A row's identity, derived from its own content.
 *
 * It must be stable across a push, a store round trip and a second device, so it
 * is built from the fields and never from an insert order or a random id. Time,
 * kind and verdict alone would collapse two different items answered in the same
 * millisecond; adding the item matters, because a grammar drill answers several
 * points in a burst and losing one of them silently would look like a learner
 * who answered nothing.
 *
 * The one genuine collapse is answering the *same item* twice in the same
 * millisecond with the same verdict. That is indistinguishable from one answer,
 * and treating it as two would let a retry inflate a count.
 */
export function attemptFingerprint(attempt: PracticeAttempt): string {
  const at = new Date(attempt.at).toISOString();
  const parts = [
    at,
    attempt.kind,
    attempt.correct ? "1" : "0",
    attempt.point ?? "",
    attempt.exerciseId ?? "",
    attempt.tones ? attempt.tones.join(".") : "",
  ];
  return parts.join("|");
}

/** One row, in the shape the route sends and the server stores. */
export function attemptToPush(attempt: PracticeAttempt): AttemptPush {
  const payload: Record<string, unknown> = {};
  for (const key of ATTEMPT_KEYS) {
    const value = attempt[key];
    if (value !== undefined) payload[key] = value;
  }
  return {
    fingerprint: attemptFingerprint(attempt),
    at: new Date(attempt.at).toISOString(),
    kind: attempt.kind,
    band: attempt.band,
    correct: attempt.correct,
    payload,
  };
}

/** A stored row back into the log's own shape, for `parseAttempt` to check. */
export function attemptFromRow(row: AttemptPush): PracticeAttempt {
  return {
    at: new Date(row.at).toISOString(),
    kind: row.kind,
    band: row.band,
    correct: row.correct,
    ...(row.payload as Omit<PracticeAttempt, "at" | "kind" | "band" | "correct">),
  };
}

/**
 * The newest rows worth sending.
 *
 * The log is capped at 500 in the browser and the route accepts far fewer per
 * request, so the tail is what travels: an old row the server is missing is a
 * row the app itself can no longer read.
 */
export function attemptsToPush(log: ReadonlyArray<PracticeAttempt>): AttemptPush[] {
  const seen = new Set<string>();
  const out: AttemptPush[] = [];
  for (let index = log.length - 1; index >= 0; index -= 1) {
    const row = attemptToPush(log[index]);
    if (seen.has(row.fingerprint)) continue;
    seen.add(row.fingerprint);
    out.push(row);
  }
  return out;
}

export interface AttemptMerge {
  log: PracticeAttempt[];
  /** Rows this browser had never seen. */
  added: number;
}

/**
 * Union the server's rows into this browser's log.
 *
 * Both sides are already validated — the browser by `parseAttempt` on read, the
 * route by the same parser after stripping the column shape — so this compares
 * identity, not content. Order is time, because every reader of the log (weak
 * tones, the milestone rules, "recent" windows) assumes it.
 */
export function mergeAttempts(
  local: ReadonlyArray<PracticeAttempt>,
  remote: ReadonlyArray<PracticeAttempt>,
): AttemptMerge {
  const known = new Set(local.map((attempt) => attemptFingerprint(attempt)));
  const added: PracticeAttempt[] = [];
  for (const attempt of remote) {
    const fingerprint = attemptFingerprint(attempt);
    if (known.has(fingerprint)) continue;
    known.add(fingerprint);
    added.push(attempt);
  }
  if (added.length === 0) return { log: local.slice(), added: 0 };
  const log = [...local, ...added].sort((left, right) => Date.parse(left.at) - Date.parse(right.at));
  return { log, added: added.length };
}

export const MAX_ATTEMPTS_PER_PUSH = 200;

/**
 * What a push on page-hide may carry.
 *
 * `keepalive` — and `navigator.sendBeacon`, which has the same ceiling — caps the
 * request body at 64 KiB, while a full deck of 400 cards is already about 90 KiB
 * on its own. A flush that reused the full payload would therefore fail *silently*
 * at exactly the moment it matters, so it sends the three things that cannot be
 * reconstructed instead:
 *
 *  - evidence: bounded at 64 rows by the atlas, a few kilobytes;
 *  - attempts: the newest 100, because the practice log is the raw history;
 *  - cards reviewed since the last confirmed push, capped, because those answers
 *    happened in the window this flush exists to protect.
 *
 * A card reviewed before that window is already on the server from an earlier
 * sync, and a card whose interval is one step stale is repaired on the next load
 * — the browser keeps the truth and `mergeCards` refuses to rewind it.
 */
export const MAX_FLUSH_ATTEMPTS = 100;
export const MAX_FLUSH_CARDS = 60;

export function buildFlushPayload(
  evidence: ReadonlyArray<EvidenceRecord>,
  cards: ReadonlyArray<LocalReviewCard>,
  log: ReadonlyArray<PracticeAttempt>,
  since: Date | null,
): SyncPayload {
  const recent = since
    ? cards.filter((card) => {
        const at = card.card.lastReview?.getTime();
        return typeof at === "number" && at > since.getTime();
      })
    : cards;
  return {
    evidence: evidenceToPush(evidence).slice(0, MAX_EVIDENCE_PER_SYNC),
    cards: cardsToPush(recent).slice(0, MAX_FLUSH_CARDS),
    attempts: attemptsToPush(log).slice(0, MAX_FLUSH_ATTEMPTS),
  };
}

/**
 * A byte-identical signature of what a push would send.
 *
 * The flush runs on every tab-hide and page-hide, and most of those happen when
 * nothing has been learned since the last push. Comparing this before the request
 * is what makes "sync when you leave" free for a learner who changed nothing, so
 * a reader who flicks between two tabs does not fill the rate limiter.
 *
 * The arrays are already ordered by their builders — evidence by milestone, cards
 * by word id, attempts newest first — so this is stable for equal content and
 * different for any added row. Its length is bounded by the per-sync caps.
 */
export function syncSignature(payload: SyncPayload): string {
  return JSON.stringify(payload);
}
