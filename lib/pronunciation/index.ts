/**
 * Pronunciation Analysis Module
 *
 * Unified interface for pronunciation assessment.
 *
 * Two kinds of scoring live here and must be reported separately:
 *  - `analyzePronunciation` — segmental accuracy, fluency and completeness from
 *    Azure Speech. It never returns a tone score for `zh-CN`.
 *  - the tone scorer in `./tone-scorer` — our own speaker-relative F0 + DTW
 *    scoring of pitch shape. Callers run it on decoded PCM and merge the result.
 */

import { analyzePronunciation as analyzeAzure } from './azure-assessment';
import type { PronunciationConfig } from './azure-assessment';
import type { PronunciationResult } from './types';

export * from './types';
export {
  analyzePronunciation as analyzeAzurePronunciation,
  encodeAssessmentConfig,
  type PronunciationConfig,
} from './azure-assessment';
export * from './tone-scorer';

export type PronunciationProvider = 'azure';

export interface PronunciationOptions extends PronunciationConfig {
  provider?: PronunciationProvider;
}

/**
 * Analyse pronunciation with the configured provider.
 *
 * Throws `PronunciationUnavailableError` when credentials are missing, and a
 * `PronunciationRequestError` / `PronunciationRecognitionError` when the
 * provider could not produce a real result. It never falls back to fake scores.
 */
export async function analyzePronunciation(
  audioData: string | ArrayBuffer | ArrayBufferView | Blob,
  referenceText: string,
  options: PronunciationOptions = {},
): Promise<PronunciationResult> {
  const provider = options.provider ?? 'azure';

  if (provider !== 'azure') {
    throw new Error(`Unsupported pronunciation provider: ${provider}`);
  }

  return analyzeAzure(audioData, referenceText, {
    subscriptionKey: options.subscriptionKey,
    region: options.region,
    language: options.language ?? 'zh-CN',
  });
}
