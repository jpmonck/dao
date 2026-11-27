/**
 * Shared vocabulary for pronunciation assessment.
 *
 * Two independent measurements are represented here and must stay separate:
 *
 *  - `PronunciationResult` — segmental accuracy, fluency, completeness and an
 *    overall score. These come from Azure Speech and are only ever populated
 *    with values Azure actually returned.
 *  - `ToneAssessment` — pitch-contour tone scoring. Azure has no tone score for
 *    `zh-CN`, so this is computed locally by `tone-scorer.ts` and merged in by
 *    the API route.
 *
 * Nothing in this module fabricates a score. A score is either a measured
 * number or `null` with a stated reason.
 */

/** Chao tone number. 0 is the neutral tone. */
export type ToneNumber = 0 | 1 | 2 | 3 | 4;

export type ToneVerdict = 'match' | 'close' | 'wrong';

/**
 * Where a tone score came from.
 * - `pitch-contour`: our own F0 + DTW scorer ran on decoded PCM.
 * - `unavailable`: it could not run; `overall` is `null` and `note` says why.
 */
export type ToneSource = 'pitch-contour' | 'unavailable';

export interface PronunciationPhoneme {
  phoneme: string;
  /** Azure `AccuracyScore` for this phoneme (0-100), or `null` if absent. */
  accuracyScore: number | null;
  offsetMs: number;
  durationMs: number;
}

export interface PronunciationWord {
  word: string;
  /** Azure `AccuracyScore` for this word (0-100), or `null` if absent. */
  accuracyScore: number | null;
  /** Azure `ErrorType`: None | Mispronunciation | Omission | Insertion | UnexpectedBreak | MissingBreak. */
  errorType: string;
  offsetMs: number;
  durationMs: number;
  phonemes: PronunciationPhoneme[];
}

export interface SyllableToneScore {
  /** Zero-based position in the reference text. */
  index: number;
  expectedTone: ToneNumber;
  /** 0-100, derived from the DTW distance. Provisional mapping; see `tone-scorer.ts`. */
  score: number;
  /** Normalised DTW path cost in speaker-relative semitones. */
  distance: number;
  verdict: ToneVerdict;
}

export interface ToneAssessment {
  /** Mean per-syllable tone score (0-100), or `null` when tone scoring did not run. */
  overall: number | null;
  source: ToneSource;
  perSyllable: SyllableToneScore[];
  /** Plain-language explanation, including why `overall` is `null` when it is. */
  note: string;
}

/**
 * Result of a real Azure pronunciation assessment.
 *
 * `toneAccuracy` is deliberately typed `number | null` and is ALWAYS `null`
 * from `azure-assessment.ts`: Azure does not return a tone score for `zh-CN`.
 * The API route replaces it with the pitch-contour result, or leaves it `null`.
 */
export interface PronunciationResult {
  accuracy: number | null;
  fluency: number | null;
  completeness: number | null;
  pron: number | null;
  toneAccuracy: number | null;
  words: PronunciationWord[];
  suggestions: string[];
  /** Azure `RecognitionStatus`, e.g. `Success`. */
  recognitionStatus: string;
  /** Duration of the recognised utterance in milliseconds, when Azure reports it. */
  durationMs: number | null;
}

/**
 * The provider is not configured (no subscription key / region).
 * The API route maps this to HTTP 503 with `configured: false`.
 */
export class PronunciationUnavailableError extends Error {
  readonly configured = false;

  constructor(message: string, readonly hint?: string) {
    super(message);
    this.name = 'PronunciationUnavailableError';
  }
}

/**
 * The request could not be completed: bad input, network failure, or an
 * unexpected HTTP status from Azure. Never used to hide a lack of credentials.
 */
export class PronunciationRequestError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly detail?: string,
  ) {
    super(message);
    this.name = 'PronunciationRequestError';
  }
}

/**
 * Azure reached a decision but did not recognise speech (`RecognitionStatus`
 * was not `Success`). There are no scores to report; we do not invent any.
 */
export class PronunciationRecognitionError extends Error {
  constructor(
    message: string,
    readonly recognitionStatus: string,
    readonly detail?: string,
  ) {
    super(message);
    this.name = 'PronunciationRecognitionError';
  }
}
