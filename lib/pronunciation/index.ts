/**
 * Pronunciation Analysis Module
 * 
 * Unified interface for pronunciation assessment
 */

import { analyzePronunciation as analyzeAzure, PronunciationResult } from './azure-assessment';

export type PronunciationProvider = 'azure' | 'speechsuper';

export interface PronunciationOptions {
  provider?: PronunciationProvider;
  language?: string;
  [key: string]: any;
}

/**
 * Analyze pronunciation and provide feedback
 */
export async function analyzePronunciation(
  audioData: string | ArrayBuffer | Blob,
  referenceText: string,
  options: PronunciationOptions = {}
): Promise<PronunciationResult> {
  const provider = options.provider || (process.env.PRONUNCIATION_PROVIDER as PronunciationProvider) || 'azure';

  try {
    switch (provider) {
      case 'azure':
        return await analyzeAzure(audioData, referenceText, {
          language: options.language || 'zh-CN',
          ...options,
        });

      case 'speechsuper':
        // TODO: Implement SpeechSuper integration
        throw new Error('SpeechSuper integration not yet implemented');

      default:
        throw new Error(`Unsupported pronunciation provider: ${provider}`);
    }
  } catch (error) {
    console.error(`[Pronunciation ${provider}] Error:`, error);
    throw error;
  }
}

