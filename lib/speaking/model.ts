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
import { createReplyStream } from "./stream";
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
  "No AI tutor is connected. The loop runs on the course's own written scenes: it responds to whether you were understood, but it is not an open conversation.";

function noteForValidation(reason: Exclude<Validation, { ok: true }>["reason"]): string {
  switch (reason) {
    case "latin":
      return "The AI tutor answered in English, so the written line from the lesson was used instead.";
    case "too-long":
      return "The AI tutor's answer was too long for one exchange, so the written line was used instead.";
    case "unmet-vocabulary":
      return "The AI tutor used a character you have not met, so the written line was used instead.";
    case "empty":
    default:
      return "The AI tutor returned nothing usable, so the written line was used instead.";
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
        note: `The AI tutor service answered ${response.status}, so the written line was used instead.`,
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
      note: "The AI tutor did not answer in time, so the written line was used instead.",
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
    note: "The AI tutor wrote this line. It was checked against the characters you have met.",
    reason: "ok",
  };
}

/** What a streamed attempt produced, including the characters already sent. */
export interface StreamedModelResult {
  result: ModelResult;
  /** Epoch ms when the first character was handed to `onText`, or null. */
  firstTokenAt: number | null;
  /** Characters that were already delivered before a failure. */
  emitted: string;
  /**
   * True when text reached the learner and *then* failed validation, so the
   * caller must replace what it showed rather than silently falling back.
   */
  retract: boolean;
}

/**
 * Ask the model for one line and hand it over as it is written.
 *
 * Same guard rails as `generateModelReply`, applied while the sentence is still
 * arriving: a character the learner has not met stops the stream, because
 * showing it and then taking it back is only acceptable when it is rare and
 * clearly explained. A refused line always ends in the authored one.
 *
 * The first *valid* character is the first token. A model that opens with an
 * out-of-band character never produces one, which is the honest answer: nothing
 * the learner could read had arrived.
 */
export async function streamModelReply(
  input: ModelReplyInput & {
    apiKey?: string;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
    now?: () => number;
  },
  onText: (chunk: string) => void,
): Promise<StreamedModelResult> {
  const now = input.now ?? (() => Date.now());
  const apiKey = input.apiKey ?? process.env.DEEPSEEK_API_KEY;
  if (!apiKey) {
    return {
      result: { configured: false, reply: null, pinyin: null, note: NO_MODEL_NOTE, reason: "no-key" },
      firstTokenAt: null,
      emitted: "",
      retract: false,
    };
  }

  const messages = buildModelMessages(input);
  const doFetch = input.fetchImpl ?? fetch;
  const timeoutMs = input.timeoutMs ?? MODEL_TIMEOUT_MS;

  const extractor = createReplyStream();
  let emitted = "";
  let firstTokenAt: number | null = null;
  let hanziSeen = 0;
  let refusal: Validation | null = null;

  const hand = (text: string): void => {
    if (!text || refusal) return;
    // Validate character by character and emit the safe prefix. A bad character
    // stops the sentence there, but the part that already passed is still true
    // and already on screen — so it is reported back for replacement rather than
    // pretended never to have existed.
    let safe = "";
    for (const char of text) {
      if (HAN.test(char)) {
        hanziSeen += 1;
        if (hanziSeen > MODEL_MAX_CHARACTERS) {
          refusal = { ok: false, reason: "too-long" };
          break;
        }
        if (!input.metCharacters.has(char)) {
          refusal = { ok: false, reason: "unmet-vocabulary" };
          break;
        }
      }
      safe += char;
    }
    if (!safe) return;
    if (firstTokenAt === null) firstTokenAt = now();
    emitted += safe;
    onText(safe);
  };

  try {
    const response = await doFetch("https://api.deepseek.com/chat/completions", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey}`,
        accept: "text/event-stream",
      },
      body: JSON.stringify({
        model: "deepseek-chat",
        messages: [
          { role: "system", content: messages.system },
          { role: "user", content: messages.user },
        ],
        temperature: 0.5,
        max_tokens: 120,
        stream: true,
        response_format: { type: "json_object" },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok || !response.body) {
      return {
        result: {
          configured: true,
          reply: null,
          pinyin: null,
          note: `The AI tutor service answered ${response.status}, so the written line was used instead.`,
          reason: "request-failed",
        },
        firstTokenAt: null,
        emitted,
        retract: false,
      };
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let pending = "";

    // DeepSeek streams `data: {...}` frames separated by blank lines. A frame
    // can arrive split, so the tail after the last separator is kept.
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      pending += decoder.decode(value, { stream: true });
      let boundary = pending.indexOf("\n\n");
      while (boundary >= 0) {
        const frame = pending.slice(0, boundary);
        pending = pending.slice(boundary + 2);
        for (const line of frame.split("\n")) {
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          let delta: string | null = null;
          try {
            const parsed = JSON.parse(payload) as {
              choices?: Array<{ delta?: { content?: unknown } }>;
            };
            const content = parsed.choices?.[0]?.delta?.content;
            delta = typeof content === "string" ? content : null;
          } catch {
            continue;
          }
          if (delta) hand(extractor.push(delta));
          if (refusal) break;
        }
        if (refusal) break;
        boundary = pending.indexOf("\n\n");
      }
      if (refusal) break;
    }

    if (refusal) {
      await reader.cancel().catch(() => undefined);
      const reason = (refusal as { ok: false; reason: Exclude<Validation, { ok: true }>["reason"] })
        .reason;
      return {
        result: {
          configured: true,
          reply: null,
          pinyin: null,
          note: noteForValidation(reason),
          reason: "invalid",
        },
        firstTokenAt,
        emitted,
        retract: emitted.length > 0,
      };
    }

    const reply = (extractor.text() ?? "").trim();
    const validation = validateModelReply(reply, input.metCharacters);
    if (!validation.ok) {
      const streamed = emitted.length > 0;
      return {
        result: {
          configured: true,
          reply: null,
          pinyin: null,
          note: noteForValidation(validation.reason),
          reason: "invalid",
        },
        firstTokenAt,
        emitted,
        // Text has already been shown; the caller must replace it.
        retract: streamed,
      };
    }

    // Nothing was handed over because the model wrapped the sentence in a shape
    // the extractor could not follow, but the whole reply is valid.
    if (emitted.length === 0) {
      hand(validation.reply);
    }

    return {
      result: {
        configured: true,
        reply: validation.reply,
        pinyin: pinyin(validation.reply, { toneType: "symbol", type: "string" }),
        note: "The AI tutor wrote this line. It was checked against the characters you have met.",
        reason: "ok",
      },
      firstTokenAt,
      emitted,
      retract: false,
    };
  } catch {
    return {
      result: {
        configured: true,
        reply: null,
        pinyin: null,
        note: "The AI tutor did not answer in time, so the written line was used instead.",
        reason: "request-failed",
      },
      firstTokenAt,
      emitted,
      retract: emitted.length > 0,
    };
  }
}
