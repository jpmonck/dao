import { NextRequest, NextResponse } from "next/server";

import type { EvidenceRecord } from "@/lib/atlas/evidence";
import { getWord } from "@/lib/content/load";
import { createClient } from "@/lib/supabase/server";
import { isMissingTable, missingTableMessage } from "@/lib/supabase/missing-table";
import {
  cardRowToPull,
  MAX_CARDS_PER_SYNC,
  MAX_EVIDENCE_PER_SYNC,
  type CardPull,
  type CardPush,
  type EvidencePush,
} from "@/lib/sync/merge";
import { parseCardPush, parseEvidencePush } from "@/lib/sync/validate";

/**
 * GET  /api/sync — this account's resolved evidence and review deck, for a
 *                  browser to merge.
 * POST /api/sync — push this browser's evidence and reviewed cards up.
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
 * This route is why accounts exist. It never gates content.
 */

export const dynamic = "force-dynamic";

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

  return json({ evidence, cards, ...(cardsError ? { cardsError } : {}) });
}

export async function POST(req: NextRequest) {
  const auth = await authenticated();
  if ("error" in auth) return auth.error;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Body must be valid JSON." }, 400);
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ error: "Body must be a JSON object." }, 400);
  }

  const record = body as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (key !== "evidence" && key !== "cards") {
      return json({ error: `Unexpected field: ${key}.` }, 400);
    }
  }

  const rawEvidence = record.evidence ?? [];
  const rawCards = record.cards ?? [];
  if (!Array.isArray(rawEvidence) || !Array.isArray(rawCards)) {
    return json({ error: "evidence and cards must be arrays." }, 400);
  }
  if (rawEvidence.length > MAX_EVIDENCE_PER_SYNC) {
    return json({ error: `At most ${MAX_EVIDENCE_PER_SYNC} evidence records per sync.` }, 400);
  }
  if (rawCards.length > MAX_CARDS_PER_SYNC) {
    return json({ error: `At most ${MAX_CARDS_PER_SYNC} cards per sync.` }, 400);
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

  let evidenceWritten = 0;
  let cardsWritten = 0;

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

    if (isMissingTable(error)) return json({ error: missingTableMessage("atlas_evidence") }, 503);
    if (error) return json({ error: "Could not save this progress." }, 500);
    evidenceWritten = data?.length ?? 0;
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

    if (isMissingTable(error)) return json({ error: missingTableMessage("hsk_item_progress") }, 503);
    if (error) return json({ error: "Could not save these cards." }, 500);
    cardsWritten = data?.length ?? 0;
  }

  return json({ ok: true, evidence: evidenceWritten, cards: cardsWritten });
}
