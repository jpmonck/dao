import { NextRequest, NextResponse } from "next/server";

import type { HskBand } from "@/content/schema";
import { clientAddress, createRateLimiter, RATE_LIMITED_MESSAGE } from "@/lib/api/rate-limit";
import { readJsonBody } from "@/lib/api/request-body";
import { getUnits } from "@/lib/content/load";
import { MAX_EXCHANGES } from "@/lib/speaking/plan";
import { MAX_TRANSCRIPT, runTurn } from "@/lib/speaking/turn";

/**
 * One exchange of the speaking loop.
 *
 *   GET  /api/speaking/turn   -> whether a model is configured
 *   POST /api/speaking/turn   -> grade one answer and choose the app's reply
 *
 * The body is only `{ band, seed, index, attempt, transcript }`. The expected
 * answer is rebuilt from the authored corpus on the server, so a client cannot
 * send itself an easy target. A missing model key is a normal `200` with
 * `model.configured: false`; it is not an error page.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json(
    {
      model: { configured: Boolean(process.env.DEEPSEEK_API_KEY) },
      exchanges: MAX_EXCHANGES,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

function bad(message: string) {
  return NextResponse.json({ error: message }, { status: 400 });
}

/**
 * The loop is anonymous by design — a learner without an account practises
 * here — and every exchange can call a paid grader. Sixty turns in ten minutes
 * is several full sessions; the limit only ever reaches a script.
 */
const limiter = createRateLimiter({ limit: 60, windowMs: 10 * 60_000 });

function integer(value: unknown, min: number, max: number): number | null {
  if (typeof value !== "number" || !Number.isInteger(value)) return null;
  if (value < min || value > max) return null;
  return value;
}

export async function POST(req: NextRequest) {
  // The limit is spent before the body is read: an anonymous POST that reaches
  // a paid grader is the expensive case, and a script should not be able to
  // skip the counter by sending a body that fails validation later.
  const decision = limiter.check(clientAddress(req));
  if (!decision.ok) {
    return NextResponse.json(
      { error: RATE_LIMITED_MESSAGE },
      {
        status: 429,
        headers: {
          "Retry-After": String(decision.retryAfterSeconds),
          "Cache-Control": "no-store",
        },
      },
    );
  }

  const body = await readJsonBody(req);
  if (!body.ok) {
    if (body.reason === "too_large") {
      return NextResponse.json(
        { error: "body must be at most 256 KiB" },
        { status: 413, headers: { "Cache-Control": "no-store" } },
      );
    }
    return bad("body must be a JSON object");
  }

  const record = body.value;

  const band = integer(record.band, 1, 7);
  if (band === null) return bad("band must be an integer from 1 to 7");

  const seed = integer(record.seed, 0, 2_147_483_647);
  if (seed === null) return bad("seed must be a non-negative integer");

  const index = integer(record.index, 0, MAX_EXCHANGES - 1);
  if (index === null) return bad(`index must be an integer from 0 to ${MAX_EXCHANGES - 1}`);

  const attempt = integer(record.attempt, 1, 3);
  if (attempt === null) return bad("attempt must be an integer from 1 to 3");

  if (typeof record.transcript !== "string") return bad("transcript must be a string");
  if (record.transcript.length > MAX_TRANSCRIPT) {
    return bad(`transcript must be at most ${MAX_TRANSCRIPT} characters`);
  }
  if (record.typed !== undefined && typeof record.typed !== "boolean") {
    return bad("typed must be a boolean when present");
  }

  // The position orders the band's scenes, so it changes which sentence sits at
  // `index`. Bounded by this band's real length rather than a constant: the
  // syllabus is content, and a constant here is a second copy of it that would
  // fail the day a band grew.
  const position =
    record.position === undefined
      ? undefined
      : integer(record.position, 1, getUnits(band as HskBand).length);
  if (record.position !== undefined && position === null) {
    return bad("position must be a unit index inside this band");
  }

  if (record.exchangeId !== undefined && typeof record.exchangeId !== "string") {
    return bad("exchangeId must be a string when present");
  }
  if (typeof record.exchangeId === "string" && record.exchangeId.length > 64) {
    return bad("exchangeId must be at most 64 characters");
  }

  const result = await runTurn({
    band: band as HskBand,
    seed,
    index,
    attempt,
    transcript: record.transcript,
    typed: record.typed === true,
    ...(position === null || position === undefined ? {} : { position }),
    ...(typeof record.exchangeId === "string" ? { exchangeId: record.exchangeId } : {}),
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(
    { evaluation: result.evaluation, turn: result.turn, model: result.model },
    { headers: { "Cache-Control": "no-store" } },
  );
}
