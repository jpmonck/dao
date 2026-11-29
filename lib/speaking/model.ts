/**
 * The model branch, and its guard rails.
 *
 * A key being present does not make the conversation open. The model is asked
 * for one short Mandarin line, and every Han character it uses is checked
 * against the characters the learner has actually met. A reply that fails the
 * check is discarded and the authored line is used instead, with the UI saying
 * so. That is cheaper and more honest than showing the learner a sentence they
 * cannot read and calling it a reply.
 *
 * No request-time TTS. Model lines are played by the browser's own speech
 * synthesiser; authored lines keep their generated clips.
 */

import { pinyin } from "pinyin-pro";
import type { LoopCheck } from "./evaluate";
import type { SpeakingExchange } from "./types";

export const MODEL_TIMEOUT_MS = 6_000;
export const MODEL_MAX_CHARACTERS = 30;

const HAN = /[\u3400-\u9fff]/;
const LATIN = /[A-Za-z]/;

export interface ModelReplyInput {
  band: number;
  exchange: SpeakingExchange;
  check: LoopCheck;
  transcript: string;
  metCharacters: ReadonlySet<string>;
}

export interface ModelMessages {
  system: string;
  user: string;
}

function allowed(metCharacters: ReadonlySet<string>): string {
  return [...metCharacters].sort((left, right) => left.localeCompare(right)).join("");
}

export function buildModelMessages(input: ModelReplyInput): ModelMessages {
  const system = [
    `You are a patient Mandarin conversation partner for an HSK ${input.band} learner.`,
    "Reply with ONE short Mandarin sentence, at most 20 characters.",
    "Hard rules:",
    "- Use only the characters listed below, plus Chinese punctuation (，。！？).",
    "- No English, no pinyin, no digits.",
    "- If the learner was not understood, repeat the app's line as a question so they can try again.",
    "- If the learner was understood, acknowledge briefly and continue the scene.",
    `Allowed characters: ${allowed(input.metCharacters)}`,
    'Return JSON only: {"reply":"..."}',
  ].join("\n");

  const user = [
    `Scene: ${input.exchange.sceneTitle} — ${input.exchange.sceneSetting}`,
    `The app said: ${input.exchange.promptHanzi}`,
    `A plausible answer was: ${input.exchange.expectedHanzi} (${input.exchange.expectedEn})`,
    `The learner said: ${input.transcript || "(nothing)"}`,
    `The recogniser's verdict: ${input.check.verdict}`,
    input.check.failedCharacters.length > 0
      ? `Characters that did not land: ${input.check.failedCharacters
          .map((entry) => entry.char)
          .join("")}`
      : null,
  ]
    .filter((line): line is string => Boolean(line))
    .join("\n");

  return { system, user };
}

/** Pull the reply out of a model response, tolerating a code fence or chatty wrapper. */
export function parseModelReply(content: string): string | null {
  const trimmed = content.trim();
  if (!trimmed) return null;

  const attempts = [trimmed];
  const fenced = trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  if (fenced !== trimmed) attempts.push(fenced);
  const first = trimmed.indexOf("{");
  const last = trimmed.lastIndexOf("}");
  if (first >= 0 && last > first) attempts.push(trimmed.slice(first, last + 1));

  for (const attempt of attempts) {
    try {
      const parsed: unknown = JSON.parse(attempt);
      if (parsed && typeof parsed === "object" && "reply" in parsed) {
        const reply = (parsed as { reply?: unknown }).reply;
        if (typeof reply === "string") return reply.trim();
      }
    } catch {
      // Try the next shape.
    }
  }

  // Plain text is allowed only when it is clearly already the sentence.
  if (!trimmed.includes("{") && trimmed.length <= 80 && HAN.test(trimmed)) {
    return trimmed.replace(/^["'「]+|["'」]+$/g, "").trim();
  }
  return null;
}

export type Validation =
  | { ok: true; reply: string }
  | { ok: false; reason: "empty" | "latin" | "too-long" | "unmet-vocabulary" };

export function validateModelReply(
  reply: string,
  metCharacters: ReadonlySet<string>,
): Validation {
  const trimmed = reply.trim().replace(/^["'「]+|["'」]+$/g, "").trim();
  if (!trimmed) return { ok: false, reason: "empty" };
  if (LATIN.test(trimmed)) return { ok: false, reason: "latin" };

  const hanzi = [...trimmed].filter((char) => HAN.test(char));
  if (hanzi.length === 0) return { ok: false, reason: "empty" };
  if (hanzi.length > MODEL_MAX_CHARACTERS) return { ok: false, reason: "too-long" };
  if (hanzi.some((char) => !metCharacters.has(char))) {
    return { ok: false, reason: "unmet-vocabulary" };
  }
  return { ok: true, reply: trimmed };
}

export interface ModelResult {
  configured: boolean;
  reply: string | null;
  pinyin: string | null;
  note: string | null;
  reason: "no-key" | "ok" | "request-failed" | "invalid" | "not-called";
}

export const NO_MODEL_NOTE =
  "No model is connected. The loop is running the authored script: the app branches on whether you were understood, but it is not an open conversation.";

function noteForValidation(reason: Exclude<Validation, { ok: true }>["reason"]): string {
  switch (reason) {
    case "latin":
      return "The model answered in English, so the authored Mandarin line was used instead.";
    case "too-long":
      return "The model's answer was too long for one exchange, so the authored line was used instead.";
    case "unmet-vocabulary":
      return "The model used a character you have not met, so the authored line was used instead.";
    case "empty":
    default:
      return "The model returned nothing usable, so the authored line was used instead.";
  }
}

/**
 * Ask the model for one line. Never throws: a missing key, a timeout, a bad
 * status and bad vocabulary are all normal states with a scripted fallback.
 */
export async function generateModelReply(
  input: ModelReplyInput & {
    apiKey?: string;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  },
): Promise<ModelResult> {
  const apiKey = input.apiKey ?? process.env.DEEPSEEK_API_KEY;
  if (!apiKey) {
    return { configured: false, reply: null, pinyin: null, note: NO_MODEL_NOTE, reason: "no-key" };
  }

  const messages = buildModelMessages(input);
  const doFetch = input.fetchImpl ?? fetch;
  const timeoutMs = input.timeoutMs ?? MODEL_TIMEOUT_MS;

  let content: string;
  try {
    const response = await doFetch("https://api.deepseek.com/chat/completions", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "deepseek-chat",
        messages: [
          { role: "system", content: messages.system },
          { role: "user", content: messages.user },
        ],
        temperature: 0.5,
        max_tokens: 120,
        response_format: { type: "json_object" },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      return {
        configured: true,
        reply: null,
        pinyin: null,
        note: `The model service answered ${response.status}, so the authored line was used instead.`,
        reason: "request-failed",
      };
    }

    const body = (await response.json()) as {
      choices?: Array<{ message?: { content?: unknown } }>;
    };
    const raw = body.choices?.[0]?.message?.content;
    content = typeof raw === "string" ? raw : "";
  } catch {
    return {
      configured: true,
      reply: null,
      pinyin: null,
      note: "The model did not answer in time, so the authored line was used instead.",
      reason: "request-failed",
    };
  }

  const parsed = parseModelReply(content);
  if (!parsed) {
    return {
      configured: true,
      reply: null,
      pinyin: null,
      note: noteForValidation("empty"),
      reason: "invalid",
    };
  }

  const validation = validateModelReply(parsed, input.metCharacters);
  if (!validation.ok) {
    return {
      configured: true,
      reply: null,
      pinyin: null,
      note: noteForValidation(validation.reason),
      reason: "invalid",
    };
  }

  return {
    configured: true,
    reply: validation.reply,
    pinyin: pinyin(validation.reply, { toneType: "symbol", type: "string" }),
    note: "A model wrote this line. It was checked against the characters you have met.",
    reason: "ok",
  };
}
