import { NextRequest, NextResponse } from 'next/server';
import { pinyin } from 'pinyin-pro';
import { createClient } from '@/lib/supabase/server';
import { createRateLimiter, RATE_LIMITED_MESSAGE } from '@/lib/api/rate-limit';
import {
  PronunciationRecognitionError,
  PronunciationRequestError,
  PronunciationUnavailableError,
  analyzePronunciation,
  decodeWavToMonoFloat32,
  extractPitchContour,
  normaliseContour,
  PITCH_HOP_MS,
  scoreSequence,
  toSemitones,
  type ToneAssessment,
  type ToneNumber,
} from '@/lib/pronunciation';

/**
 * Pronunciation Analysis Endpoint
 *
 * Azure Speech provides segmental accuracy, fluency and completeness for
 * `zh-CN`. It does NOT provide a tone score (prosody assessment is en-US only),
 * so tone is measured separately here from the learner's F0 contour. If either
 * half cannot be measured, it is reported as `null` with a reason — never
 * filled in with a guess.
 *
 * Accepts either:
 *   - multipart/form-data with `audio` (WAV/PCM file), `referenceText`, and
 *     optional `tones` (comma-separated digits, e.g. "3,3,4"), or
 *   - JSON `{ audioData, referenceText, analysisType, tones? }` where
 *     `audioData` is base64 (a `data:` URL prefix is tolerated).
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
/** Bound the CPU spent on pitch tracking per request. */
const MAX_ANALYSIS_SECONDS = 30;
/** Below this many voiced frames we do not claim a tone score. */
const MIN_VOICED_FRAMES = 8;
/** The research doc's floor: below ~40% voicing the contour is not reliable. */
const MIN_VOICED_COVERAGE = 0.4;

/**
 * Every accepted take is one Azure assessment. Forty in ten minutes is more
 * takes than any lesson contains, so the window never reaches a learner who is
 * actually practising — only a loop.
 */
const limiter = createRateLimiter({ limit: 40, windowMs: 10 * 60_000 });

class PayloadTooLargeError extends Error {}

interface AnalyzeInput {
  audio: Buffer;
  referenceText: string;
  tones: ToneNumber[] | null;
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !user) {
      return json({ error: 'Unauthorized' }, 401);
    }

    // Each take is one Azure assessment. Forty in ten minutes is more takes
    // than a lesson contains; a loop reaches it quickly.
    const decision = limiter.check(user.id);
    if (!decision.ok) {
      return json(
        { error: RATE_LIMITED_MESSAGE },
        429,
        { 'Retry-After': String(decision.retryAfterSeconds) },
      );
    }

    // Fast rejection before buffering a large body. The multipart envelope adds
    // a small amount of overhead, hence the slack; the decoded audio is checked
    // against the exact limit below.
    const declaredLength = Number.parseInt(req.headers.get('content-length') ?? '', 10);
    if (Number.isFinite(declaredLength) && declaredLength > MAX_AUDIO_BYTES + 1024 * 1024) {
      return json(
        { error: `Audio is too large. The limit is ${MAX_AUDIO_BYTES / (1024 * 1024)} MB.` },
        413,
      );
    }

    const input = await readInput(req);

    const result = await analyzePronunciation(input.audio, input.referenceText, {
      language: 'zh-CN',
    });

    const tone = computeToneAssessment(input.audio, input.referenceText, input.tones);

    return json(
      {
        ok: true,
        provider: 'azure',
        accuracy: result.accuracy,
        fluency: result.fluency,
        completeness: result.completeness,
        pron: result.pron,
        // Top-level mirror of the merged tone score for older callers.
        toneAccuracy: tone.overall,
        tone: {
          overall: tone.overall,
          source: tone.source,
          perSyllable: tone.perSyllable,
          note: tone.note,
        },
        words: result.words,
        suggestions: [...result.suggestions, ...toneSuggestions(tone, input.referenceText)],
      },
      200,
    );
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      return json({ error: error.message }, 413);
    }

    if (error instanceof PronunciationUnavailableError) {
      // The operator detail names environment variables and belongs in the
      // server log, not in a public response body.
      console.error('[pronunciation] unavailable:', error.message, error.hint ?? '');
      return json(
        {
          error:
            'Pronunciation scoring is not set up on this deployment. Your take still gets the on-device tone reading.',
          configured: false,
        },
        503,
      );
    }

    if (error instanceof PronunciationRecognitionError) {
      return json(
        {
          error: error.message,
          configured: true,
          recognitionStatus: error.recognitionStatus,
          detail: error.detail ?? null,
        },
        422,
      );
    }

    if (error instanceof PronunciationRequestError) {
      // Input problems keep their 400; upstream provider problems become 502.
      const status = error.status === 400 ? 400 : 502;
      return json(
        {
          error: error.message,
          configured: true,
          detail: error.detail ?? null,
        },
        status,
      );
    }

    console.error('[Pronunciation Analyze] Unexpected error:', error);
    return json(
      {
        error: error instanceof Error ? error.message : 'Failed to analyze pronunciation',
        configured: true,
      },
      500,
    );
  }
}

async function readInput(req: NextRequest): Promise<AnalyzeInput> {
  const contentType = req.headers.get('content-type') ?? '';

  if (contentType.includes('multipart/form-data')) {
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      throw new PronunciationRequestError('Malformed multipart/form-data body.', 400);
    }

    const audio = form.get('audio');
    const referenceText = form.get('referenceText');
    const tones = parseTones(form.get('tones'));

    if (!audio || typeof audio === 'string') {
      throw new PronunciationRequestError('An `audio` file part is required.', 400);
    }
    if (typeof referenceText !== 'string' || referenceText.trim().length === 0) {
      throw new PronunciationRequestError('A non-empty `referenceText` is required.', 400);
    }

    const audioBytes = Buffer.from(new Uint8Array(await audio.arrayBuffer()));
    assertSize(audioBytes);

    return { audio: audioBytes, referenceText: referenceText.trim(), tones };
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new PronunciationRequestError('Malformed JSON body.', 400);
  }

  const record = (body ?? {}) as Record<string, unknown>;
  const audioData = record.audioData;
  const referenceText = record.referenceText;
  const tones = parseTones(record.tones ?? null);

  if (typeof audioData !== 'string' || audioData.length === 0) {
    throw new PronunciationRequestError('`audioData` (base64) is required.', 400);
  }
  if (typeof referenceText !== 'string' || referenceText.trim().length === 0) {
    throw new PronunciationRequestError('A non-empty `referenceText` is required.', 400);
  }

  const audioBytes = Buffer.from(
    audioData.replace(/^data:[^;,]+;base64,/, '').trim(),
    'base64',
  );
  assertSize(audioBytes);

  return { audio: audioBytes, referenceText: referenceText.trim(), tones };
}

function assertSize(audio: Buffer): void {
  if (audio.byteLength === 0) {
    throw new PronunciationRequestError('The audio payload is empty.', 400);
  }
  if (audio.byteLength > MAX_AUDIO_BYTES) {
    throw new PayloadTooLargeError(
      `Audio is too large (${audio.byteLength} bytes). The limit is ${MAX_AUDIO_BYTES} bytes.`,
    );
  }
}

function parseTones(raw: unknown): ToneNumber[] | null {
  if (raw === null || raw === undefined) return null;
  if (Array.isArray(raw)) {
    return raw.length === 0 ? null : raw.map(toTone);
  }
  if (typeof raw !== 'string' || raw.trim().length === 0) return null;

  const parts = raw
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  return parts.length === 0 ? null : parts.map(toTone);
}

function toTone(value: unknown): ToneNumber {
  const text = String(value).trim();
  if (!/^[0-4]$/.test(text)) {
    throw new PronunciationRequestError(
      `Invalid tone "${text}". Tones must be digits 0-4, comma-separated (e.g. "3,3,4").`,
      400,
    );
  }
  return Number(text) as ToneNumber;
}

/**
 * Compute a tone assessment from the learner's F0 contour, or explain why not.
 *
 * Every `null` path is explicit: no WAV decoder, too little voicing, no tone
 * labels. We never substitute a guessed score.
 */
function computeToneAssessment(
  audio: Buffer,
  referenceText: string,
  providedTones: ToneNumber[] | null,
): ToneAssessment {
  const decoded = decodeWavToMonoFloat32(audio);
  if (!decoded) {
    return unavailable(
      'Tone scoring needs a PCM WAV upload (16-bit mono is ideal); this payload was not decodable WAV. Azure scores above are still real.',
    );
  }

  if (decoded.durationMs < 300) {
    return unavailable('The recording is shorter than 300 ms, which is too little for a pitch contour.');
  }

  const maxSamples = Math.floor(decoded.sampleRate * MAX_ANALYSIS_SECONDS);
  const truncated = decoded.samples.length > maxSamples;
  const samples = truncated ? decoded.samples.subarray(0, maxSamples) : decoded.samples;
  const analysedSeconds = samples.length / decoded.sampleRate;

  const contour = extractPitchContour(samples, decoded.sampleRate);
  if (contour.hz.length < MIN_VOICED_FRAMES) {
    return unavailable(
      'No stable voiced pitch was detected. Try again in a quieter place, closer to the microphone.',
    );
  }

  const expectedTones = providedTones ?? tonesFromReferenceText(referenceText);
  if (expectedTones.length === 0) {
    return unavailable(
      'No tone labels were available for this text. Pass `tones` as comma-separated digits (e.g. "3,3,4") to enable tone scoring.',
    );
  }

  const expectedFrames = Math.max(1, (analysedSeconds * 1000) / PITCH_HOP_MS);
  const coverage = Math.min(1, contour.hz.length / expectedFrames);
  if (coverage < MIN_VOICED_COVERAGE) {
    return unavailable(
      `Only ${Math.round(coverage * 100)}% of the recording carried voiced pitch, below the 40% floor. The contour is not reliable enough to score.`,
    );
  }

  const semitones = toSemitones(contour.hz);
  if (semitones.length === 0) {
    return unavailable('The pitch contour could not be converted to speaker-relative semitones.');
  }

  // Bound the DTW work; the whole contour is resampled, then split per syllable.
  const resampled = normaliseContour(semitones, Math.min(400, Math.max(40, semitones.length)));
  const sequence = scoreSequence(resampled, expectedTones);
  const scored = sequence.perSyllable.filter((syllable) => Number.isFinite(syllable.distance));

  if (scored.length === 0) {
    return unavailable('There was not enough contour data per syllable to score any tone.');
  }

  const labelSource = providedTones
    ? 'tone labels supplied with the request'
    : 'lexical tones from pinyin-pro (一/不 sandhi applied, third-tone sandhi is not)';

  const notes = [
    `Pitch-shape score from ${scored.length} syllable slice(s), relative to this speaker's median F0.`,
    `It measures tone contour shape, not the correctness of articulation. Syllable boundaries are split proportionally, not force-aligned, so pauses can shift them.`,
    `Labels: ${labelSource}.`,
    `Voiced coverage ${Math.round(coverage * 100)}%.`,
    `Thresholds are provisional and uncalibrated against human ratings; treat this as a screening signal, not a verdict.`,
  ];
  if (truncated) {
    notes.push(`Only the first ${MAX_ANALYSIS_SECONDS} s were analysed.`);
  }
  const unscored = sequence.perSyllable.length - scored.length;
  if (unscored > 0) {
    notes.push(
      `${unscored} syllable slice(s) had too little contour data (distance Infinity); show those as unavailable, not as an error.`,
    );
  }

  return {
    overall: sequence.overall,
    source: 'pitch-contour',
    perSyllable: sequence.perSyllable,
    note: notes.join(' '),
  };
}

function unavailable(note: string): ToneAssessment {
  return { overall: null, source: 'unavailable', perSyllable: [], note };
}

/**
 * Derive lexical tone numbers from the Han characters in the reference text.
 * pinyin-pro applies 一/不 sandhi; third-tone sandhi needs phrase-level context
 * and is not attempted here (see docs/research/PRONUNCIATION.md §2).
 */
function tonesFromReferenceText(text: string): ToneNumber[] {
  const han = Array.from(text)
    .filter((character) => /\p{Script=Han}/u.test(character))
    .join('');
  if (han.length === 0) return [];

  try {
    const digits = pinyin(han, { pattern: 'num', type: 'array' }) as string[];
    const tones: ToneNumber[] = [];
    for (const digit of digits) {
      const value = Number.parseInt(digit, 10);
      if (value >= 0 && value <= 4) tones.push(value as ToneNumber);
    }
    return tones;
  } catch {
    return [];
  }
}

function toneSuggestions(tone: ToneAssessment, referenceText: string): string[] {
  if (tone.overall === null) return [];

  const hanzi = Array.from(referenceText).filter((character) =>
    /\p{Script=Han}/u.test(character),
  );

  return tone.perSyllable
    .filter((syllable) => syllable.verdict === 'wrong')
    .slice(0, 2)
    .map((syllable) => {
      const character = hanzi[syllable.index];
      const label = character ? `“${character}”` : `Syllable ${syllable.index + 1}`;
      return `${label} did not match the expected tone ${syllable.expectedTone} pitch shape.`;
    });
}

function json(body: unknown, status: number, extraHeaders: Record<string, string> = {}): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', ...extraHeaders },
  });
}