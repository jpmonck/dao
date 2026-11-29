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
import { NO_MODEL_NOTE, generateModelReply } from "./model";
import { buildSpeakingPlan, metCharactersForUnits } from "./plan";
import { scriptedTurn } from "./reply";
import type { AppTurn } from "./types";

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
}

export interface TurnModel {
  configured: boolean;
  /** True only when the line shown was written by the model. */
  used: boolean;
  note: string | null;
}

export type TurnResult =
  | { ok: true; evaluation: LoopCheck; turn: AppTurn; model: TurnModel }
  | { ok: false; status: 400; error: string };

export async function runTurn(
  input: TurnInput,
  deps: { apiKey?: string; fetchImpl?: typeof fetch } = {},
): Promise<TurnResult> {
  const plan = buildSpeakingPlan({ band: input.band, seed: input.seed });
  const exchange = plan.exchanges[input.index];
  if (!exchange) {
    return {
      ok: false,
      status: 400,
      error: "index is outside this loop; reload the page to get a fresh plan",
    };
  }

  const check = evaluateUtterance(exchange, input.transcript);
  let turn = scriptedTurn({
    exchange,
    check,
    attempt: input.attempt,
    index: input.index,
    total: plan.exchanges.length,
  });

  const hasKey = Boolean(deps.apiKey ?? process.env.DEEPSEEK_API_KEY);
  let model: TurnModel = {
    configured: hasKey,
    used: false,
    note: hasKey ? null : NO_MODEL_NOTE,
  };

  if (check.verdict === "understood" && input.attempt === 1 && !input.typed) {
    const result = await generateModelReply({
      band: input.band,
      exchange,
      check,
      transcript: check.transcript,
      metCharacters: metCharactersForUnits(plan.exchanges.map((entry) => entry.unitId)),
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

  return { ok: true, evaluation: check, turn, model };
}
