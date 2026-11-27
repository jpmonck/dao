/**
 * Azure Speech Services TTS Integration
 * 
 * Alternative TTS provider with excellent Mandarin support
 */

export interface AzureSpeechConfig {
  subscriptionKey: string;
  region: string;
  voiceName?: string;
  language?: string;
}

export interface AzureTTSResponse {
  audioUrl: string;
  audioBuffer?: ArrayBuffer;
  text: string;
  duration: number;
  speakingStyle: string;
}

// Azure Neural Voice names for Mandarin (Beijing accent)
const VOICE_NAMES: Record<string, string> = {
  formal: 'zh-CN-XiaoxiaoNeural', // Female, general
  casual: 'zh-CN-XiaoyiNeural', // Female, young
  auntie: 'zh-CN-XiaomoNeural', // Female, warm
  uncle: 'zh-CN-YunxiNeural', // Male, friendly
  teen: 'zh-CN-XiaoyiNeural', // Female, young
  business: 'zh-CN-YunxiNeural', // Male, professional
};

export async function generateSpeechAzure(
  text: string,
  speakingStyle: string = 'casual',
  config?: Partial<AzureSpeechConfig>
): Promise<AzureTTSResponse> {
  const subscriptionKey = config?.subscriptionKey || process.env.AZURE_SPEECH_KEY;
  const region = config?.region || process.env.AZURE_SPEECH_REGION || 'eastus';
  
  if (!subscriptionKey) {
    throw new Error('Azure Speech subscription key is required');
  }

  const voiceName = config?.voiceName || VOICE_NAMES[speakingStyle] || VOICE_NAMES.casual;
  const language = config?.language || 'zh-CN';

  // Get access token
  const tokenResponse = await fetch(
    `https://${region}.api.cognitive.microsoft.com/sts/v1.0/issueToken`,
    {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': subscriptionKey,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
    }
  );

  if (!tokenResponse.ok) {
    throw new Error(`Failed to get Azure Speech token: ${tokenResponse.status}`);
  }

  const accessToken = await tokenResponse.text();

  // Generate speech
  const ssml = `
    <speak version='1.0' xml:lang='${language}'>
      <voice xml:lang='${language}' name='${voiceName}'>
        ${escapeXml(text)}
      </voice>
    </speak>
  `.trim();

  try {
    const speechResponse = await fetch(
      `https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/ssml+xml',
          'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
        },
        body: ssml,
      }
    );

    if (!speechResponse.ok) {
      const error = await speechResponse.text();
      throw new Error(`Azure Speech API error: ${speechResponse.status} - ${error}`);
    }

    const audioBuffer = await speechResponse.arrayBuffer();
    
    // Estimate duration
    const wordCount = text.length;
    const duration = (wordCount / 150) * 60;

    return {
      audioUrl: '', // Will be set after upload
      audioBuffer,
      text,
      duration,
      speakingStyle,
    };
  } catch (error) {
    console.error('[Azure Speech TTS] Error:', error);
    throw error;
  }
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

