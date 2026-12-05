/**
 * TTS provider abstraction for the static audio pipeline.
 *
 * Everything here is server-only: it reads secrets from the environment and
 * uses `node:crypto` to derive stable content-addressed file names. Do not
 * import this module from a client component.
 *
 * The contract is deliberately small. The pipeline needs exactly one thing
 * from a provider — bytes for a (text, lang, voice, rate) tuple — and the
 * storage layer above it decides where those bytes live. Swapping Azure for
 * ElevenLabs must not change a single line of the generator.
 */

import { createHash } from "node:crypto";

export interface TtsRequest {
  text: string;
  lang: "zh" | "en";
  voice: string;
  /** 1 = normal. < 1 slows the delivery; Azure renders this as SSML prosody. */
  rate?: number;
  format: "mp3";
}

export interface TtsResult {
  audio: Uint8Array;
  contentType: string;
  provider: string;
  voice: string;
}

export interface TtsProvider {
  name: string;
  synthesize(req: TtsRequest): Promise<TtsResult>;
}

export type VoiceRole = "narrator" | "tutor" | "learner";

/** Azure Speech list price used for the budget report, in USD per 1M chars. */
export const COST_PER_MILLION_CHARS = 16;

export function estimateCostUsd(characters: number): number {
  return (characters / 1_000_000) * COST_PER_MILLION_CHARS;
}

// ---------------------------------------------------------------------------
// Voices and cache keys
// ---------------------------------------------------------------------------

const VOICES: Record<TtsRequest["lang"], Record<VoiceRole, string>> = {
  zh: {
    narrator: "zh-CN-YunxiNeural",
    tutor: "zh-CN-XiaoxiaoNeural",
    learner: "zh-CN-YunyangNeural",
  },
  // Jenny is the only English voice the script needs today; all English lines
  // in a lesson are narrator instructions.
  en: {
    narrator: "en-US-JennyNeural",
    tutor: "en-US-JennyNeural",
    learner: "en-US-JennyNeural",
  },
};

/**
 * Stable provider voice for a role. This is the *Azure* name; other providers
 * translate it (see `resolveElevenLabsVoice`) rather than callers branching.
 */
export function voiceFor(role: VoiceRole, lang: TtsRequest["lang"]): string {
  return VOICES[lang][role] ?? VOICES[lang].narrator;
}

/**
 * Content-addressed storage key: `zh/<sha1>.mp3`.
 *
 * The hash deliberately includes the language and excludes the voice/rate.
 * The same sentence at 0.8x and 0.95x is one file: the timeline slows playback
 * itself, and pre-generating every rate multiplier would triple the cost for
 * no perceptual gain. Including the language keeps identical English glosses
 * and Mandarin text in separate namespaces.
 */
export function slugFor(text: string, lang: TtsRequest["lang"]): string {
  const digest = createHash("sha1").update(`${lang}|${text}`, "utf8").digest("hex");
  return `${lang}/${digest}.mp3`;
}

// ---------------------------------------------------------------------------
// Azure Speech
// ---------------------------------------------------------------------------

const AZURE_TOKEN_URL = (region: string) =>
  `https://${region}.api.cognitive.microsoft.com/sts/v1.0/issueToken`;
const AZURE_TTS_URL = (region: string) =>
  `https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`;
const AZURE_OUTPUT_FORMAT = "audio-24khz-48kbitrate-mono-mp3";

interface AzureTokenCache {
  region: string;
  token: string;
}

let azureTokenCache: AzureTokenCache | null = null;
let azureTokenInFlight: Promise<string> | null = null;

/**
 * How long a single network call may take before it is abandoned.
 *
 * Without this a hung socket never settles: `fetch` has no default timeout, so
 * one stalled request blocks a generation worker forever and the run sits at
 * zero CPU looking healthy. A bounded failure is recoverable — the retry loop
 * sees an error and tries again, and a run that ends with a reported failure is
 * honest about what it did not do.
 */
const TOKEN_TIMEOUT_MS = 15_000;
const SYNTH_TIMEOUT_MS = 45_000;

async function requestAzureToken(region: string, key: string): Promise<string> {
  const response = await fetch(AZURE_TOKEN_URL(region), {
    method: "POST",
    headers: {
      "Ocp-Apim-Subscription-Key": key,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(
      `Azure Speech token request failed (${response.status} ${response.statusText})` +
        (body ? `: ${body.slice(0, 500)}` : ""),
    );
  }

  return response.text();
}

/**
 * One token per process. Concurrent callers share a single in-flight request
 * so a concurrency-4 job does not issue four tokens. `refresh` forces a new
 * token after a 401 (cached tokens are valid for ~10 minutes).
 */
async function getAzureToken(region: string, key: string, refresh = false): Promise<string> {
  if (refresh) {
    azureTokenCache = null;
    azureTokenInFlight = null;
  }

  if (azureTokenCache && azureTokenCache.region === region) {
    return azureTokenCache.token;
  }

  if (!azureTokenInFlight) {
    azureTokenInFlight = requestAzureToken(region, key)
      .then((token) => {
        azureTokenCache = { region, token };
        return token;
      })
      .finally(() => {
        azureTokenInFlight = null;
      });
  }

  return azureTokenInFlight;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function localeFor(lang: TtsRequest["lang"]): string {
  return lang === "zh" ? "zh-CN" : "en-US";
}

/** 0.9 -> "-10%", 1.1 -> "+10%", 1/undefined -> null. */
function prosodyRate(rate?: number): string | null {
  if (rate === undefined || rate === 1) return null;
  const clamped = Math.min(1.5, Math.max(0.5, rate));
  const percent = Math.round((clamped - 1) * 100);
  return `${percent > 0 ? "+" : ""}${percent}%`;
}

export function buildAzureSsml(req: Pick<TtsRequest, "text" | "lang" | "voice" | "rate">): string {
  const locale = localeFor(req.lang);
  const body = escapeXml(req.text);
  const rate = prosodyRate(req.rate);
  const spoken = rate ? `<prosody rate="${rate}">${body}</prosody>` : body;

  return [
    `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${locale}">`,
    `  <voice name="${escapeXml(req.voice)}">`,
    `    ${spoken}`,
    `  </voice>`,
    `</speak>`,
  ].join("\n");
}

export function azureProvider(): TtsProvider {
  return {
    name: "azure",
    async synthesize(req: TtsRequest): Promise<TtsResult> {
      const key = process.env.AZURE_SPEECH_KEY;
      const region = process.env.AZURE_SPEECH_REGION;
      if (!key || !region) {
        throw new Error(
          "Azure TTS requires AZURE_SPEECH_KEY and AZURE_SPEECH_REGION to be set.",
        );
      }

      const ssml = buildAzureSsml(req);

      const send = async (token: string): Promise<Response> =>
        fetch(AZURE_TTS_URL(region), {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/ssml+xml",
            "X-Microsoft-OutputFormat": AZURE_OUTPUT_FORMAT,
            "User-Agent": "dao-audio-generator",
          },
          body: ssml,
          signal: AbortSignal.timeout(SYNTH_TIMEOUT_MS),
        });

      let token = await getAzureToken(region, key);
      let response = await send(token);

      if (response.status === 401) {
        // Cached token expired: drop it, mint a fresh one, retry exactly once.
        await response.text().catch(() => "");
        token = await getAzureToken(region, key, true);
        response = await send(token);
      }

      if (!response.ok) {
        const body = await response.text().catch(() => "");
        throw new Error(
          `Azure TTS failed (${response.status} ${response.statusText})` +
            (body ? `: ${body.slice(0, 500)}` : ""),
        );
      }

      const audio = new Uint8Array(await response.arrayBuffer());
      return {
        audio,
        contentType: "audio/mpeg",
        provider: "azure",
        voice: req.voice,
      };
    },
  };
}

// ---------------------------------------------------------------------------
// ElevenLabs
// ---------------------------------------------------------------------------

const ELEVENLABS_MODEL = "eleven_multilingual_v2";
/**
 * Rachel. Multilingual v2 speaks Mandarin acceptably, and every account has
 * access to this voice. Override with ELEVENLABS_VOICE_ID / _ZH / _EN.
 */
const ELEVENLABS_DEFAULT_VOICE = "21m00Tcm4TlvDq8ikWAM";

/**
 * Azure names look like `zh-CN-YunxiNeural` and mean nothing to ElevenLabs.
 * Prefer explicit env configuration, then a caller-supplied raw voice id, then
 * the multilingual default.
 */
function resolveElevenLabsVoice(lang: TtsRequest["lang"], requested: string): string {
  const langSpecific =
    lang === "zh" ? process.env.ELEVENLABS_VOICE_ZH : process.env.ELEVENLABS_VOICE_EN;
  if (langSpecific) return langSpecific;
  if (process.env.ELEVENLABS_VOICE_ID) return process.env.ELEVENLABS_VOICE_ID;
  if (requested && !/^[a-z]{2}-[A-Z]{2}-/.test(requested)) return requested;
  return ELEVENLABS_DEFAULT_VOICE;
}

export function elevenlabsProvider(): TtsProvider {
  return {
    name: "elevenlabs",
    async synthesize(req: TtsRequest): Promise<TtsResult> {
      const apiKey = process.env.ELEVENLABS_API_KEY;
      if (!apiKey) {
        throw new Error("ElevenLabs TTS requires ELEVENLABS_API_KEY to be set.");
      }

      const voiceId = resolveElevenLabsVoice(req.lang, req.voice);
      const response = await fetch(
        `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`,
        {
          method: "POST",
          headers: {
            "xi-api-key": apiKey,
            Accept: "audio/mpeg",
            "Content-Type": "application/json",
          },
          // ElevenLabs has no SSML prosody; `rate` cannot be expressed here.
          body: JSON.stringify({
            text: req.text,
            model_id: ELEVENLABS_MODEL,
          }),
          signal: AbortSignal.timeout(SYNTH_TIMEOUT_MS),
        },
      );

      if (!response.ok) {
        const body = await response.text().catch(() => "");
        throw new Error(
          `ElevenLabs TTS failed (${response.status} ${response.statusText})` +
            (body ? `: ${body.slice(0, 500)}` : ""),
        );
      }

      const audio = new Uint8Array(await response.arrayBuffer());
      return {
        audio,
        contentType: "audio/mpeg",
        provider: "elevenlabs",
        voice: voiceId,
      };
    },
  };
}

// ---------------------------------------------------------------------------
// Selection
// ---------------------------------------------------------------------------

/** Throws a precise error. Used when no credentials are present. */
export function nullProvider(): TtsProvider {
  return {
    name: "none",
    async synthesize(): Promise<TtsResult> {
      throw new Error(
        "No TTS provider configured: set AZURE_SPEECH_KEY + AZURE_SPEECH_REGION " +
          "(preferred) or ELEVENLABS_API_KEY.",
      );
    },
  };
}

/**
 * Azure first: it is cheaper, the voice set is richer for Mandarin tone work,
 * and it accepts SSML prosody for slowed drills. ElevenLabs is the fallback.
 */
export function pickProvider(): TtsProvider {
  if (process.env.AZURE_SPEECH_KEY && process.env.AZURE_SPEECH_REGION) {
    return azureProvider();
  }
  if (process.env.ELEVENLABS_API_KEY) {
    return elevenlabsProvider();
  }
  return nullProvider();
}
