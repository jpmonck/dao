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
 * Nothing in this file talks to the network or to a database. `POST /api/sync`
 * applies the same rules in SQL, and `scripts/db/schema-check.ts` asserts the
 * SQL agrees with these — a merge rule that exists twice must be tested twice.
 */

import {
  resolveEvidence,
  type EvidenceRecord,
} from "@/lib/atlas/evidence";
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
}

/** What the server returns: its own resolved evidence, for the browser to merge. */
export interface SyncPull {
  evidence: EvidencePush[];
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
): SyncPayload {
  return {
    evidence: evidenceToPush(evidence).slice(0, MAX_EVIDENCE_PER_SYNC),
    cards: cardsToPush(cards).slice(0, MAX_CARDS_PER_SYNC),
  };
}
