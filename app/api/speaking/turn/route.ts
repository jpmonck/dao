import { NextRequest, NextResponse } from "next/server";

import type { HskBand } from "@/content/schema";
import { clientAddress, createRateLimiter, RATE_LIMITED_MESSAGE } from "@/lib/api/rate-limit";
import { readJsonBody } from "@/lib/api/request-body";
import { getUnits } from "@/lib/content/load";
import { MAX_EXCHANGES } from "@/lib/speaking/plan";
import { NO_MODEL_NOTE } from "@/lib/speaking/model";
import { sseFrame } from "@/lib/speaking/stream";
import { MAX_TRANSCRIPT, gradeTurn, runTurn, streamTurn, type TurnInput } from "@/lib/speaking/turn";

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
 *
 * Two response shapes, chosen by the request's `Accept`:
 *
 *   application/json        one object, the whole turn (the default)
 *   text/event-stream       the grade at once, then the model's line as it is
 *                           written, then the final turn with its timing
 *
 * The streamed shape exists because the model call is the only slow part of the
 * loop, and waiting for a whole sentence to arrive before showing any of it makes
 * a two-second reply feel like four. Grading is local and synchronous, so it is
 * sent first and is never behind the network.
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

  const startedAt = Date.now();
  const input: TurnInput = {
    band: band as HskBand,
    seed,
    index,
    attempt,
    transcript: record.transcript,
    typed: record.typed === true,
    ...(position === null || position === undefined ? {} : { position }),
    ...(typeof record.exchangeId === "string" ? { exchangeId: record.exchangeId } : {}),
  };

  const wantsStream = (req.headers.get("accept") ?? "").includes("text/event-stream");

  if (!wantsStream) {
    const result = await runTurn(input);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(
      { evaluation: result.evaluation, turn: result.turn, model: result.model },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  // Grade before committing to a stream, so a desync is still a plain 409 the
  // client can act on rather than an error frame inside a 200.
  const graded = gradeTurn(input);
  if (!graded.ok) {
    return NextResponse.json({ error: graded.error }, { status: graded.status });
  }
  const { grade } = graded;
  const configured = Boolean(process.env.DEEPSEEK_API_KEY);
  const willStreamModel = grade.asksModel && configured;

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(sseFrame(event, data)));
      };

      // The authored line is withheld only when a model is about to write the
      // real one; otherwise showing it now is the whole answer.
      const shown = willStreamModel
        ? { ...grade.turn, hanzi: null, pinyin: null, audio: null, en: "Waiting for the reply." }
        : grade.turn;

      send("grade", {
        evaluation: grade.evaluation,
        turn: shown,
        model: { configured, used: false, note: configured ? null : NO_MODEL_NOTE },
      });
      const firstTokenMs = Date.now() - startedAt;

      if (!willStreamModel) {
        send("final", {
          turn: grade.turn,
          model: { configured, used: false, note: configured ? null : NO_MODEL_NOTE },
          timing: { firstTokenMs, totalMs: Date.now() - startedAt, source: "authored" },
        });
        controller.close();
        return;
      }

      const streamed = await streamTurn(input, {
        onText: (text) => send("delta", { text }),
      });

      if (!streamed.ok) {
        // Grading already succeeded, so this is only a plan that moved between
        // the two calls. Say so rather than streaming a sentence from nowhere.
        send("error", { error: streamed.error, status: streamed.status });
        controller.close();
        return;
      }

      if (streamed.retract) {
        // Characters were already on screen and then failed validation. The
        // client replaces them with the authored line, which is the only
        // honest thing to do with a sentence that broke a promise.
        send("retract", { turn: grade.turn, note: streamed.turn.model.note });
      }

      const modelFirstToken =
        streamed.firstTokenAt === null ? Date.now() : streamed.firstTokenAt - startedAt;

      send("final", {
        turn: streamed.turn.turn,
        model: streamed.turn.model,
        timing: {
          firstTokenMs: Math.max(0, modelFirstToken),
          totalMs: Date.now() - startedAt,
          source: "model",
        },
      });
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      // Proxies that buffer would defeat the whole point.
      "cache-control": "no-store, no-transform",
      "x-accel-buffering": "no",
    },
  });
}
