/**
 * Azure Speech pronunciation assessment (REST, no SDK).
 *
 * POST https://{region}.stt.speech.microsoft.com/speech/recognition/
 *        conversation/cognitiveservices/v1?language=zh-CN&format=detailed
 *
 * with a base64-encoded `Pronunciation-Assessment` header. We ask for
 * `Granularity: Phoneme` and `Dimension: Comprehensive`, which for `zh-CN`
 * yields segmental accuracy, fluency, completeness and an overall score —
 * plus per-word and per-phoneme detail.
 *
 * What Azure does NOT return for `zh-CN` (see docs/research/PRONUNCIATION.md §4):
 *   - no tone score or tone label,
 *   - no `ProsodyScore` (prosody assessment is `en-US` only),
 *   - no syllable-level score.
 *
 * Therefore this module never sets `toneAccuracy` to a number. It is always
 * `null`; the API route merges in `lib/pronunciation/tone-scorer.ts`.
 *
 * There is no synthetic fallback anywhere in this file. Missing credentials,
 * network failures, and negative recognition results are all typed errors.
 */

import {
  PronunciationRecognitionError,
  PronunciationRequestError,
  PronunciationUnavailableError,
  type PronunciationPhoneme,
  type PronunciationResult,
  type PronunciationWord,
} from './types';

export interface PronunciationConfig {
  subscriptionKey?: string;
  region?: string;
  language?: string;
}

/** Azure auth tokens are valid for ~10 minutes; refresh a little early. */
const TOKEN_TTL_MS = 9 * 60 * 1000;
const TOKEN_TIMEOUT_MS = 10_000;
const ASSESSMENT_TIMEOUT_MS = 30_000;
/** Maximum number of characters of an Azure error body we echo back. */
const MAX_ERROR_DETAIL = 400;

interface CachedToken {
  token: string;
  expiresAt: number;
}

/** In-process token cache, keyed by region. */
const tokenCache = new Map<string, CachedToken>();

/** Shape of the subset of Azure's short-audio response that we read. */
interface AzureAssessmentResponse {
  RecognitionStatus?: string;
  Offset?: number;
  Duration?: number;
  DisplayText?: string;
  NBest?: Array<{
    Confidence?: number;
    Lexical?: string;
    Display?: string;
    PronunciationAssessment?: {
      AccuracyScore?: number;
      FluencyScore?: number;
      CompletenessScore?: number;
      PronScore?: number;
      ProsodyScore?: number;
    };
    Words?: AzureWord[];
  }>;
  error?: { code?: string; message?: string };
}

interface AzureWord {
  Word?: string;
  Offset?: number;
  Duration?: number;
  PronunciationAssessment?: {
    AccuracyScore?: number;
    ErrorType?: string;
  };
  Phonemes?: Array<{
    Phoneme?: string;
    Offset?: number;
    Duration?: number;
    PronunciationAssessment?: {
      AccuracyScore?: number;
    };
  }>;
}

/**
 * Analyse a learner's recording against `referenceText`.
 *
 * @param audioData base64 (optionally a `data:` URL), raw bytes, or a Blob of
 *   16 kHz 16-bit mono WAV/PCM.
 * @throws PronunciationUnavailableError when no subscription key is configured.
 * @throws PronunciationRequestError on bad input, network failure, or an
 *   unexpected HTTP response from Azure.
 * @throws PronunciationRecognitionError when Azure did not recognise speech.
 */
export async function analyzePronunciation(
  audioData: string | ArrayBuffer | ArrayBufferView | Blob,
  referenceText: string,
  config: PronunciationConfig = {},
): Promise<PronunciationResult> {
  const subscriptionKey = config.subscriptionKey ?? process.env.AZURE_SPEECH_KEY;
  const region = config.region ?? process.env.AZURE_SPEECH_REGION;
  const language = config.language ?? 'zh-CN';

  if (!subscriptionKey) {
    throw new PronunciationUnavailableError(
      'Azure Speech is not configured: AZURE_SPEECH_KEY is missing.',
      'Set AZURE_SPEECH_KEY and AZURE_SPEECH_REGION (see .env.example). Pronunciation scoring is unavailable until then.',
    );
  }

  if (!region) {
    throw new PronunciationUnavailableError(
      'Azure Speech is not configured: AZURE_SPEECH_REGION is missing.',
      'Set AZURE_SPEECH_REGION to the Azure resource region (e.g. eastus, australiaeast).',
    );
  }

  if (!referenceText || referenceText.trim().length === 0) {
    throw new PronunciationRequestError('A non-empty referenceText is required.', 400);
  }

  const audio = await toAudioBuffer(audioData);
  if (audio.byteLength === 0) {
    throw new PronunciationRequestError('The audio payload is empty.', 400);
  }

  const assessmentHeader = encodeAssessmentConfig(referenceText);

  // Prefer a bearer token (Azure's documented short-audio path). If the STS
  // call fails we fall back to the subscription-key header, which the same
  // endpoint also accepts.
  const token = await acquireToken(subscriptionKey, region, false);
  let authHeaders: Record<string, string> = token
    ? { Authorization: `Bearer ${token}` }
    : { 'Ocp-Apim-Subscription-Key': subscriptionKey };

  let response = await postAssessment(audio, assessmentHeader, language, region, authHeaders);

  if (response.status === 401) {
    // Token expired or revoked. Drop it, fetch a fresh one, retry once.
    tokenCache.delete(region);
    const fresh = await acquireToken(subscriptionKey, region, true);
    authHeaders = fresh
      ? { Authorization: `Bearer ${fresh}` }
      : { 'Ocp-Apim-Subscription-Key': subscriptionKey };
    response = await postAssessment(audio, assessmentHeader, language, region, authHeaders);
  }

  if (!response.ok) {
    const detail = await readErrorDetail(response);
    const message =
      response.status === 401 || response.status === 403
        ? 'Azure Speech rejected the credentials. Check AZURE_SPEECH_KEY and AZURE_SPEECH_REGION.'
        : `Azure Speech returned HTTP ${response.status}.`;
    throw new PronunciationRequestError(message, response.status, detail);
  }

  const payload = await parseJson<AzureAssessmentResponse>(response);

  const recognitionStatus = payload.RecognitionStatus ?? 'Unknown';
  if (recognitionStatus !== 'Success') {
    throw new PronunciationRecognitionError(
      `Azure did not recognise speech (RecognitionStatus: ${recognitionStatus}). No score was produced.`,
      recognitionStatus,
      payload.error?.message,
    );
  }

  const best = payload.NBest?.[0];
  if (!best) {
    throw new PronunciationRecognitionError(
      'Azure returned no NBest hypothesis, so there is nothing to score.',
      recognitionStatus,
    );
  }

  const assessment = best.PronunciationAssessment;
  const words = (best.Words ?? []).map(mapWord);

  return {
    accuracy: finiteOrNull(assessment?.AccuracyScore),
    fluency: finiteOrNull(assessment?.FluencyScore),
    completeness: finiteOrNull(assessment?.CompletenessScore),
    pron: finiteOrNull(assessment?.PronScore),
    // Azure has no tone score for zh-CN. It is filled in by the route only if
    // our own pitch-contour scorer produced a measured value.
    toneAccuracy: null,
    words,
    suggestions: buildSuggestions(words),
    recognitionStatus,
    durationMs: ticksToMs(payload.Duration),
  };
}

/**
 * Build the `Pronunciation-Assessment` header value: base64 of the UTF-8 JSON
 * configuration. `EnableProsodyAssessment` is intentionally absent — prosody
 * assessment is `en-US` only and returns nothing for `zh-CN`.
 */
export function encodeAssessmentConfig(referenceText: string): string {
  const config = {
    ReferenceText: referenceText,
    GradingSystem: 'HundredMark',
    Granularity: 'Phoneme',
    EnableMiscue: true,
    Dimension: 'Comprehensive',
  };
  return Buffer.from(JSON.stringify(config), 'utf8').toString('base64');
}

async function acquireToken(
  subscriptionKey: string,
  region: string,
  forceRefresh: boolean,
): Promise<string | null> {
  if (!forceRefresh) {
    const cached = tokenCache.get(region);
    if (cached && cached.expiresAt > Date.now()) return cached.token;
  }

  try {
    const response = await fetch(
      `https://${region}.api.cognitive.microsoft.com/sts/v1.0/issueToken`,
      {
        method: 'POST',
        headers: {
          'Ocp-Apim-Subscription-Key': subscriptionKey,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: '',
        signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
      },
    );

    if (!response.ok) {
      // Not fatal: the caller falls back to the subscription-key header.
      console.warn(
        `[Azure Pronunciation] Token request failed with HTTP ${response.status}; falling back to the subscription-key header.`,
      );
      return null;
    }

    const token = (await response.text()).trim();
    if (!token) return null;

    tokenCache.set(region, { token, expiresAt: Date.now() + TOKEN_TTL_MS });
    return token;
  } catch (error) {
    // Network/DNS/timeout. Fall back rather than fail the whole request here;
    // if the fallback also fails, the assessment POST raises the typed error.
    console.warn(
      '[Azure Pronunciation] Token request failed:',
      error instanceof Error ? error.message : String(error),
    );
    return null;
  }
}

async function postAssessment(
  audio: Buffer,
  assessmentHeader: string,
  language: string,
  region: string,
  authHeaders: Record<string, string>,
): Promise<Response> {
  const url =
    `https://${region}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1` +
    `?language=${encodeURIComponent(language)}&format=detailed`;

  try {
    return await fetch(url, {
      method: 'POST',
      headers: {
        ...authHeaders,
        'Content-Type': 'audio/wav; codecs=audio/pcm; samplerate=16000',
        Accept: 'application/json',
        'Pronunciation-Assessment': assessmentHeader,
      },
      body: new Uint8Array(audio),
      signal: AbortSignal.timeout(ASSESSMENT_TIMEOUT_MS),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const timedOut = error instanceof Error && error.name === 'TimeoutError';
    throw new PronunciationRequestError(
      timedOut
        ? 'Azure Speech did not respond in time.'
        : 'Could not reach Azure Speech. Check the region and network connectivity.',
      undefined,
      message,
    );
  }
}

async function parseJson<T>(response: Response): Promise<T> {
  try {
    return (await response.json()) as T;
  } catch {
    throw new PronunciationRequestError(
      'Azure Speech returned a response that was not valid JSON.',
      response.status,
    );
  }
}

async function readErrorDetail(response: Response): Promise<string | undefined> {
  try {
    const text = await response.text();
    return text.slice(0, MAX_ERROR_DETAIL) || undefined;
  } catch {
    return undefined;
  }
}

async function toAudioBuffer(
  input: string | ArrayBuffer | ArrayBufferView | Blob,
): Promise<Buffer> {
  if (typeof input === 'string') {
    const base64 = input.replace(/^data:[^;,]+;base64,/, '').trim();
    return Buffer.from(base64, 'base64');
  }
  if (typeof Blob !== 'undefined' && input instanceof Blob) {
    return Buffer.from(new Uint8Array(await input.arrayBuffer()));
  }
  if (input instanceof ArrayBuffer) {
    return Buffer.from(new Uint8Array(input));
  }
  if (ArrayBuffer.isView(input)) {
    return Buffer.from(new Uint8Array(input.buffer, input.byteOffset, input.byteLength));
  }
  throw new PronunciationRequestError('Unsupported audio payload.', 400);
}

function mapWord(word: AzureWord): PronunciationWord {
  return {
    word: word.Word ?? '',
    // No 0 fallback: a missing score stays null rather than becoming a failure.
    accuracyScore: finiteOrNull(word.PronunciationAssessment?.AccuracyScore),
    errorType: word.PronunciationAssessment?.ErrorType ?? 'None',
    offsetMs: ticksToMs(word.Offset) ?? 0,
    durationMs: ticksToMs(word.Duration) ?? 0,
    phonemes: (word.Phonemes ?? []).map(mapPhoneme),
  };
}

function mapPhoneme(phoneme: {
  Phoneme?: string;
  Offset?: number;
  Duration?: number;
  PronunciationAssessment?: { AccuracyScore?: number };
}): PronunciationPhoneme {
  return {
    phoneme: phoneme.Phoneme ?? '',
    accuracyScore: finiteOrNull(phoneme.PronunciationAssessment?.AccuracyScore),
    offsetMs: ticksToMs(phoneme.Offset) ?? 0,
    durationMs: ticksToMs(phoneme.Duration) ?? 0,
  };
}

/** Azure offsets/durations are in 100-nanosecond ticks. */
function ticksToMs(ticks: number | undefined): number | null {
  if (!Number.isFinite(ticks)) return null;
  return Math.round((ticks as number) / 10_000);
}

function finiteOrNull(value: number | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * Derive a short list of practice notes from what Azure actually flagged.
 * No generic advice: every line names a word Azure marked.
 */
function buildSuggestions(words: PronunciationWord[]): string[] {
  const flagged = words
    .filter(
      (word) =>
        word.errorType !== 'None' ||
        (word.accuracyScore !== null && word.accuracyScore < 60),
    )
    .sort((a, b) => (a.accuracyScore ?? 101) - (b.accuracyScore ?? 101))
    .slice(0, 3);

  return flagged.map((word) => {
    const label = word.word || '(unclear word)';
    switch (word.errorType) {
      case 'Omission':
        return `“${label}” was not detected — say every syllable, including the final one.`;
      case 'Insertion':
        return `An extra sound was heard around “${label}”.`;
      case 'UnexpectedBreak':
      case 'MissingBreak':
        return `The rhythm around “${label}” was broken up; try keeping the phrase connected.`;
      default:
        return word.accuracyScore === null
          ? `“${label}” needs practice.`
          : `“${label}” needs practice (Azure accuracy ${Math.round(word.accuracyScore)}/100).`;
    }
  });
}
