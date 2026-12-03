import { NextRequest, NextResponse } from "next/server";

import type { EvidenceRecord } from "@/lib/atlas/evidence";
import { clientAddress, createRateLimiter, RATE_LIMITED_MESSAGE } from "@/lib/api/rate-limit";
import { readJsonBody } from "@/lib/api/request-body";
import { getWord } from "@/lib/content/load";
import { createClient } from "@/lib/supabase/server";
import { isMissingTable, missingTableMessage } from "@/lib/supabase/missing-table";
import {
  attemptFromRow,
  cardRowToPull,
  MAX_ATTEMPTS_PER_PUSH,
  MAX_CARDS_PER_SYNC,
  MAX_EVIDENCE_PER_SYNC,
  type AttemptPush,
  type CardPull,
  type CardPush,
  type EvidencePush,
} from "@/lib/sync/merge";
import { parseAttemptPush, parseCardPush, parseEvidencePush } from "@/lib/sync/validate";
import { classifyWriteError } from "@/lib/sync/write-outcome";

/**
 * GET  /api/sync — this account's resolved evidence, review deck and practice
 *                  log, for a browser to merge.
 * POST /api/sync — push this browser's evidence, reviewed cards and practice
 *                  log up.
 *
 * Both directions are merges, never replacements.
 *
 *  - The database enforces the conflict rule, not this handler. Triggers on
 *    `atlas_evidence` and `hsk_item_progress` drop an update whose work is older
 *    than what is already stored, so a phone that has been offline for a week
 *    cannot rewind a laptop's Monday answer. Putting the guard in the handler
 *    would have left every other writer — PostgREST, the SQL editor, a future
 *    route — able to overwrite newer work.
 *  - GET returns what the server has; the browser decides what is new, because
 *    the browser is the record and the server is the copy. A learner who never
 *    signs in still has everything.
 *
 * The practice log is append-only, so its merge is a union: rows are inserted
 * with `ON CONFLICT DO NOTHING` and nothing is ever updated. That is why a
 * device that has been offline for a week cannot rewind or duplicate anything by
 * pushing — the worst it can do is add rows that were genuinely missing.
 *
 * This route is why accounts exist. It never gates content.
 */

export const dynamic = "force-dynamic";

/**
 * Syncing is a page-load event, not a drill: one push and one pull when a
 * session appears. Sixty in five minutes allows every tab and reload a learner
 * could plausibly open, and stops a script using the endpoint as free storage.
 */
const limiter = createRateLimiter({ limit: 60, windowMs: 5 * 60_000 });

/**
 * How many practice rows this account keeps on the server.
 *
 * Three times what the browser can hold, so a device that has been away still
 * finds everything it missed, and a row the app can no longer read is the only
 * thing pruning ever removes.
 */
const KEEP_ATTEMPTS = MAX_ATTEMPTS_PER_PUSH * 3;

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

function configured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}

async function authenticated() {
  if (!configured()) return { error: json({ error: "Sync is unavailable." }, 503) } as const;
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user) {
    // A 401 is a normal state: the anonymous product keeps working from the
    // browser, and this is not an error the learner has to act on.
    return { error: json({ error: "Sign in to carry this across devices." }, 401) } as const;
  }
  return { supabase, userId: data.user.id } as const;
}

export async function GET() {
  const auth = await authenticated();
  if ("error" in auth) return auth.error;

  const { data, error } = await auth.supabase
    .from("atlas_evidence")
    .select("milestone_id,status,source,measurement,measured_at")
    .eq("user_id", auth.userId)
    .order("measured_at", { ascending: false })
    .limit(MAX_EVIDENCE_PER_SYNC * 4);

  if (isMissingTable(error)) return json({ error: missingTableMessage("atlas_evidence") }, 503);
  if (error) return json({ error: "Could not load this account's progress." }, 500);

  const evidence: EvidencePush[] = (data ?? []).map((row) => ({
    milestoneId: row.milestone_id as string,
    status: row.status as EvidenceRecord["status"],
    source: row.source as EvidenceRecord["source"],
    measurement: row.measurement as string,
    measuredAt: new Date(row.measured_at as string).toISOString(),
  }));

  // Cards carry the scheduling a second device cannot reconstruct. Evidence
  // alone restored every milestone and then handed the learner a deck of
  // brand-new cards, so a device switch quietly undid months of spaced review.
  //
  // The snapshot comes from the syllabus on the server rather than the browser,
  // so a push never lets a stale client rewrite a word. Rows whose word has left
  // the syllabus are skipped: there is nothing to show and nothing to grade.
  const { data: cardRows, error: cardError } = await auth.supabase
    .from("hsk_item_progress")
    .select("item_id,item_kind,stability,difficulty,reps,lapses,last_review,due,state")
    .eq("user_id", auth.userId)
    .order("updated_at", { ascending: false })
    .limit(MAX_CARDS_PER_SYNC);

  // A missing card table must not cost the learner their milestones, which are
  // already in hand. The response says which half failed and the next load
  // retries it; the evidence still carries.
  const cards: CardPull[] = [];
  let cardsError: string | null = null;
  if (isMissingTable(cardError)) cardsError = missingTableMessage("hsk_item_progress");
  else if (cardError) cardsError = "Could not load this account's review cards.";
  else {
    for (const row of cardRows ?? []) {
      const mapped = cardRowToPull(
        row as unknown as Parameters<typeof cardRowToPull>[0],
        getWord(row.item_id as string),
      );
      if (mapped) cards.push(mapped);
    }
  }

  // The practice log is the third half of "a device switch loses nothing": it is
  // what aims tomorrow's tones and what most atlas milestones actually read. A
  // learner whose milestones and deck arrive but whose log does not is shown a
  // plan for a beginner they have stopped being.
  const { data: attemptRows, error: attemptError } = await auth.supabase
    .from("practice_attempts")
    .select("fingerprint,at,kind,band,correct,payload")
    .eq("user_id", auth.userId)
    .order("at", { ascending: false })
    .limit(MAX_ATTEMPTS_PER_PUSH * 3);

  let attempts: AttemptPush[] = [];
  if (isMissingTable(attemptError)) {
    // Same rule as the cards: a missing table is reported, not fatal.
    return json({ evidence, cards, attempts, attemptsError: missingTableMessage("practice_attempts"), ...(cardsError ? { cardsError } : {}) });
  }
  if (attemptError) {
    return json({ evidence, cards, attempts, attemptsError: "Could not load this account's practice log.", ...(cardsError ? { cardsError } : {}) });
  }
  attempts = (attemptRows ?? []).map((row) => ({
    fingerprint: row.fingerprint as string,
    at: new Date(row.at as string).toISOString(),
    kind: row.kind as AttemptPush["kind"],
    band: row.band as number,
    correct: row.correct as boolean,
    payload: (row.payload ?? {}) as Record<string, unknown>,
  }));

  return json({ evidence, cards, attempts, ...(cardsError ? { cardsError } : {}) });
}

export async function POST(req: NextRequest) {
  const auth = await authenticated();
  if ("error" in auth) return auth.error;

  // Spent before the body is read: an authenticated POST that reaches three
  // table writes is the expensive case, and a body that fails validation later
  // must not skip the counter.
  const decision = limiter.check(clientAddress(req));
  if (!decision.ok) {
    return NextResponse.json(
      { error: RATE_LIMITED_MESSAGE },
      {
        status: 429,
        headers: { "Retry-After": String(decision.retryAfterSeconds), "Cache-Control": "private, no-store" },
      },
    );
  }

  // Capped while the bytes arrive. `req.json()` buffers the whole body first, so
  // without this one oversized POST costs the function its memory before any
  // field is checked — and this endpoint writes to three tables.
  const body = await readJsonBody(req);
  if (!body.ok) {
    if (body.reason === "too_large") return json({ error: "Body must be at most 256 KiB." }, 413);
    return json({ error: "Body must be a JSON object." }, 400);
  }

  const record = body.value;
  for (const key of Object.keys(record)) {
    if (key !== "evidence" && key !== "cards" && key !== "attempts") {
      return json({ error: `Unexpected field: ${key}.` }, 400);
    }
  }

  const rawEvidence = record.evidence ?? [];
  const rawCards = record.cards ?? [];
  const rawAttempts = record.attempts ?? [];
  if (!Array.isArray(rawEvidence) || !Array.isArray(rawCards) || !Array.isArray(rawAttempts)) {
    return json({ error: "evidence, cards and attempts must be arrays." }, 400);
  }
  if (rawEvidence.length > MAX_EVIDENCE_PER_SYNC) {
    return json({ error: `At most ${MAX_EVIDENCE_PER_SYNC} evidence records per sync.` }, 400);
  }
  if (rawCards.length > MAX_CARDS_PER_SYNC) {
    return json({ error: `At most ${MAX_CARDS_PER_SYNC} cards per sync.` }, 400);
  }
  if (rawAttempts.length > MAX_ATTEMPTS_PER_PUSH) {
    return json({ error: `At most ${MAX_ATTEMPTS_PER_PUSH} practice attempts per sync.` }, 400);
  }

  const evidence: EvidencePush[] = [];
  for (const entry of rawEvidence) {
    const parsed = parseEvidencePush(entry);
    if (!parsed) return json({ error: "An evidence record is not valid." }, 400);
    evidence.push(parsed);
  }

  const cards: CardPush[] = [];
  for (const entry of rawCards) {
    const parsed = parseCardPush(entry);
    if (!parsed) return json({ error: "A card is not valid." }, 400);
    cards.push(parsed);
  }

  const attempts: AttemptPush[] = [];
  for (const entry of rawAttempts) {
    const parsed = parseAttemptPush(entry);
    if (!parsed) return json({ error: "A practice row is not valid." }, 400);
    attempts.push(parsed);
  }

  let evidenceWritten = 0;
  let cardsWritten = 0;
  let attemptsWritten = 0;
  /**
   * Tables this deployment does not have yet.
   *
   * A missing table is an unapplied migration, not a bad request. Returning an
   * error for it would also cancel the pull — and the pull is the half that
   * repairs the other device — so the round trip completes with a diagnostic
   * instead. See `lib/sync/write-outcome.ts`.
   */
  const unavailable: string[] = [];

  if (evidence.length > 0) {
    const { data, error } = await auth.supabase
      .from("atlas_evidence")
      .upsert(
        evidence.map((row) => ({
          user_id: auth.userId,
          milestone_id: row.milestoneId,
          status: row.status,
          source: row.source,
          measurement: row.measurement,
          measured_at: row.measuredAt,
        })),
        { onConflict: "user_id,milestone_id" },
      )
      .select("milestone_id");

    const outcome = classifyWriteError(error, "atlas_evidence");
    if (outcome.kind === "unavailable") unavailable.push(outcome.message);
    else if (outcome.kind === "failed") return json({ error: "Could not save this progress." }, 500);
    else evidenceWritten = data?.length ?? 0;
  }

  if (cards.length > 0) {
    const { data, error } = await auth.supabase
      .from("hsk_item_progress")
      .upsert(
        cards.map((card) => ({
          user_id: auth.userId,
          item_kind: card.itemKind,
          item_id: card.wordId,
          stability: card.stability,
          difficulty: card.difficulty,
          reps: card.reps,
          lapses: card.lapses,
          last_review: card.lastReview,
          due: card.due,
          state: card.state,
          updated_at: new Date().toISOString(),
        })),
        { onConflict: "user_id,item_kind,item_id" },
      )
      .select("item_id");

    const outcome = classifyWriteError(error, "hsk_item_progress");
    if (outcome.kind === "unavailable") unavailable.push(outcome.message);
    else if (outcome.kind === "failed") return json({ error: "Could not save these cards." }, 500);
    else cardsWritten = data?.length ?? 0;
  }

  if (attempts.length > 0) {
    // `ignoreDuplicates` is `ON CONFLICT DO NOTHING`: the row already exists with
    // exactly this content, so there is nothing to overwrite. A replay is a
    // successful no-op, which is what makes a week-offline push safe.
    const { data, error } = await auth.supabase
      .from("practice_attempts")
      .insert(
        attempts.map((row) => ({
          user_id: auth.userId,
          fingerprint: row.fingerprint,
          at: row.at,
          kind: row.kind,
          band: row.band,
          correct: row.correct,
          payload: row.payload,
        })),
      )
      .select("fingerprint");

    const outcome = classifyWriteError(error, "practice_attempts");
    if (outcome.kind === "unavailable") {
      // Nothing was written, so there is nothing to prune — and the cutoff read
      // below would fail the same way.
      unavailable.push(outcome.message);
      return json({ ok: true, evidence: evidenceWritten, cards: cardsWritten, attempts: 0, unavailable });
    }
    if (outcome.kind === "failed") return json({ error: "Could not save this practice log." }, 500);
    attemptsWritten = data?.length ?? 0;

    // The browser keeps 500 rows, so anything past a few multiples of that can
    // never be read by a surface. Pruned here rather than capped on insert,
    // because a cap on insert would drop the *newest* row of a device that has
    // just come back from a long trip.
    //
    // The cutoff is read first and a missing row means "there is nothing to
    // prune": an absent boundary must not be read as "delete everything older
    // than the beginning of time", which is what a `?? epoch` would do.
    const cutoff = (
      await auth.supabase
        .from("practice_attempts")
        .select("at")
        .eq("user_id", auth.userId)
        .order("at", { ascending: false })
        .range(KEEP_ATTEMPTS, KEEP_ATTEMPTS)
    ).data?.[0]?.at as string | undefined;

    if (cutoff) {
      await auth.supabase
        .from("practice_attempts")
        .delete()
        .eq("user_id", auth.userId)
        .lt("at", cutoff);
    }
  }

  return json({
    ok: true,
    evidence: evidenceWritten,
    cards: cardsWritten,
    attempts: attemptsWritten,
    ...(unavailable.length > 0 ? { unavailable } : {}),
  });
}
