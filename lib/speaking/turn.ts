/**
 * One turn of the loop, independent of HTTP.
 *
 * The route in `app/api/speaking/turn/route.ts` is only parsing and status
 * codes; this function is where the branch is decided, so it can be tested
 * without a running server. The exchange is rebuilt from the authored plan on
 * the server: the client sends a band, a seed and an index, never the answer it
 * is being graded against.
 *
 * The model is asked only when the first answer was understood, so one loop
 * costs at most four short requests. A partial or unclear answer gets the
 * authored repair, which is cheaper and clearer than asking a model to improvise
 * a correction.
 */

import type { HskBand } from "@/content/schema";
import { evaluateUtterance, type LoopCheck } from "./evaluate";
import { NO_MODEL_NOTE, generateModelReply, streamModelReply } from "./model";
import { buildSpeakingPlan, metCharactersForUnits } from "./plan";
import { scriptedTurn } from "./reply";
import type { AppTurn, SpeakingExchange } from "./types";

/** Long enough for a real sentence; longer is recogniser noise, not a reply. */
export const MAX_TRANSCRIPT = 300;

export interface TurnInput {
  band: HskBand;
  seed: number;
  index: number;
  /** 1-based attempt on this exchange, including the one being graded. */
  attempt: number;
  transcript: string;
  /**
   * Typed answers are rehearsal. The model is not spent on them: the authored
   * reply already continues the scene, and a typed line must never become
   * speaking evidence.
   */
  typed?: boolean;
  /**
   * The learner's unit index in this band, when the page knew it.
   *
   * The plan orders scenes by nearness to it, so the plan built here must use the
   * same value the page used or `index` points at a different sentence. That
   * mismatch is what `exchangeId` catches below.
   */
  position?: number;
  /**
   * The exchange the page is showing at `index`.
   *
   * Without it there is no way to tell "the same plan" from "a plan that happens
   * to have four exchanges", and a stale page would be graded against another
   * unit's line — the learner told they mispronounced words they never said.
   */
  exchangeId?: string;
}

export interface TurnModel {
  configured: boolean;
  /** True only when the line shown was written by the model. */
  used: boolean;
  note: string | null;
}

export type TurnResult =
  | { ok: true; evaluation: LoopCheck; turn: AppTurn; model: TurnModel }
  /**
   * `409` is the desync case: the page and this build disagree about what is at
   * `index`. It is not the learner's mistake, and telling them so ("reload") is
   * the only honest answer — grading it would mark the wrong sentence.
   */
  | { ok: false; status: 400 | 409; error: string };

/** Everything grading decides, before any model is consulted. */
export interface Grade {
  evaluation: LoopCheck;
  /** The authored branch: what the loop says if no model writes the line. */
  turn: AppTurn;
  exchange: SpeakingExchange;
  metCharacters: ReadonlySet<string>;
  total: number;
  /**
   * Whether this turn will consult the model. Exposed because a streaming caller
   * has to know *before* sending the first frame whether the authored line is
   * the answer or only a fallback: showing it and then replacing it with the
   * model's line is a flicker in the one place the learner is reading.
   */
  asksModel: boolean;
}

export type GradeResult = { ok: true; grade: Grade } | { ok: false; status: 400 | 409; error: string };

/**
 * Grade one answer against the authored plan, and decide the authored branch.
 *
 * Split out from `runTurn` so the streaming route and the plain one cannot drift:
 * both call this, and it is the only place the plan is rebuilt and the exchange
 * id checked.
 */
export function gradeTurn(input: TurnInput): GradeResult {
  const plan = buildSpeakingPlan({
    band: input.band,
    seed: input.seed,
    ...(input.position === undefined ? {} : { position: input.position }),
  });
  const exchange = plan.exchanges[input.index];
  if (exchange && input.exchangeId !== undefined && input.exchangeId !== exchange.id) {
    return {
      ok: false,
      status: 409,
      error: "this loop has changed; reload the page to get a fresh plan",
    };
  }
  if (!exchange) {
    return {
      ok: false,
      status: 400,
      error: "index is outside this loop; reload the page to get a fresh plan",
    };
  }

  const check = evaluateUtterance(exchange, input.transcript);
  const turn = scriptedTurn({
    exchange,
    check,
    attempt: input.attempt,
    index: input.index,
    total: plan.exchanges.length,
  });

  return {
    ok: true,
    grade: {
      evaluation: check,
      turn,
      exchange,
      metCharacters: metCharactersForUnits(plan.exchanges.map((entry) => entry.unitId)),
      total: plan.exchanges.length,
      asksModel: check.verdict === "understood" && input.attempt === 1 && !input.typed,
    },
  };
}

export async function runTurn(
  input: TurnInput,
  deps: { apiKey?: string; fetchImpl?: typeof fetch } = {},
): Promise<TurnResult> {
  const graded = gradeTurn(input);
  if (!graded.ok) return graded;
  const { grade } = graded;

  let turn = grade.turn;
  const hasKey = Boolean(deps.apiKey ?? process.env.DEEPSEEK_API_KEY);
  let model: TurnModel = {
    configured: hasKey,
    used: false,
    note: hasKey ? null : NO_MODEL_NOTE,
  };

  if (grade.asksModel) {
    const result = await generateModelReply({
      band: input.band,
      exchange: grade.exchange,
      check: grade.evaluation,
      transcript: grade.evaluation.transcript,
      metCharacters: grade.metCharacters,
      ...(deps.apiKey !== undefined ? { apiKey: deps.apiKey } : {}),
      ...(deps.fetchImpl ? { fetchImpl: deps.fetchImpl } : {}),
    });
    model = {
      configured: result.configured,
      used: result.reply !== null,
      note: result.note,
    };

    if (result.reply) {
      turn = {
        ...turn,
        hanzi: result.reply,
        pinyin: result.pinyin,
        audio: null,
        en:
          turn.branch === "close"
            ? "Understood. The model closed the scene; the scorecard is below."
            : "Understood. The reply below was written by the model, within the characters you have met.",
      };
    }
  }

  return { ok: true, evaluation: grade.evaluation, turn, model };
}

/** The streamed variant, with the same grade and the same guard rails. */
export interface StreamedTurn {
  evaluation: LoopCheck;
  turn: AppTurn;
  model: TurnModel;
}

export type StreamedTurnResult =
  | { ok: true; turn: StreamedTurn; firstTokenAt: number | null; retract: boolean }
  | { ok: false; status: 400 | 409; error: string };

export async function streamTurn(
  input: TurnInput,
  deps: {
    apiKey?: string;
    fetchImpl?: typeof fetch;
    now?: () => number;
    onText: (text: string) => void;
  },
): Promise<StreamedTurnResult> {
  const graded = gradeTurn(input);
  if (!graded.ok) return graded;
  const { grade } = graded;

  let turn = grade.turn;
  const hasKey = Boolean(deps.apiKey ?? process.env.DEEPSEEK_API_KEY);
  let model: TurnModel = {
    configured: hasKey,
    used: false,
    note: hasKey ? null : NO_MODEL_NOTE,
  };
  let firstTokenAt: number | null = null;
  let retract = false;

  if (grade.asksModel) {
    const streamed = await streamModelReply(
      {
        band: input.band,
        exchange: grade.exchange,
        check: grade.evaluation,
        transcript: grade.evaluation.transcript,
        metCharacters: grade.metCharacters,
        ...(deps.apiKey !== undefined ? { apiKey: deps.apiKey } : {}),
        ...(deps.fetchImpl ? { fetchImpl: deps.fetchImpl } : {}),
        ...(deps.now ? { now: deps.now } : {}),
      },
      deps.onText,
    );
    model = {
      configured: streamed.result.configured,
      used: streamed.result.reply !== null,
      note: streamed.result.note,
    };
    firstTokenAt = streamed.firstTokenAt;
    retract = streamed.retract;

    if (streamed.result.reply) {
      turn = {
        ...turn,
        hanzi: streamed.result.reply,
        pinyin: streamed.result.pinyin,
        audio: null,
        en:
          turn.branch === "close"
            ? "Understood. The model closed the scene; the scorecard is below."
            : "Understood. The reply below was written by the model, within the characters you have met.",
      };
    }
  }

  return {
    ok: true,
    turn: { evaluation: grade.evaluation, turn, model },
    firstTokenAt,
    retract,
  };
}
