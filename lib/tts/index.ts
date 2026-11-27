/**
 * TTS Provider Abstraction
 * 
 * Unified interface for multiple TTS providers
 */

import { generateSpeech as generateElevenLabs, TTSResponse as ElevenLabsResponse } from './elevenlabs';
import { generateSpeechAzure, AzureTTSResponse } from './azure-speech';

export type TTSProvider = 'elevenlabs' | 'azure';

export interface TTSOptions {
  provider?: TTSProvider;
  speakingStyle?: string;
  voiceId?: string;
  [key: string]: any;
}

export interface UnifiedTTSResponse {
  audioUrl: string;
  audioBuffer?: ArrayBuffer;
  text: string;
  duration: number;
  speakingStyle: string;
  provider: TTSProvider;
}

/**
 * Generate speech using the configured provider
 */
export async function generateSpeech(
  text: string,
  options: TTSOptions = {}
): Promise<UnifiedTTSResponse> {
  const provider = options.provider || (process.env.TTS_PROVIDER as TTSProvider) || 'elevenlabs';
  const speakingStyle = options.speakingStyle || 'casual';

  try {
    let result: ElevenLabsResponse | AzureTTSResponse;

    switch (provider) {
      case 'elevenlabs':
        result = await generateElevenLabs(text, speakingStyle, {
          voiceId: options.voiceId,
          ...options,
        });
        return {
          ...result,
          provider: 'elevenlabs',
        };

      case 'azure':
        result = await generateSpeechAzure(text, speakingStyle, {
          voiceName: options.voiceId,
          ...options,
        });
        return {
          ...result,
          provider: 'azure',
        };

      default:
        throw new Error(`Unsupported TTS provider: ${provider}`);
    }
  } catch (error) {
    console.error(`[TTS ${provider}] Error:`, error);
    // Fallback to alternative provider if available
    if (provider === 'elevenlabs' && process.env.AZURE_SPEECH_KEY) {
      console.log('[TTS] Falling back to Azure Speech');
      return generateSpeech(text, { ...options, provider: 'azure' });
    } else if (provider === 'azure' && process.env.ELEVENLABS_API_KEY) {
      console.log('[TTS] Falling back to ElevenLabs');
      return generateSpeech(text, { ...options, provider: 'elevenlabs' });
    }
    throw error;
  }
}

