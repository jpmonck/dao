import { NextRequest, NextResponse } from 'next/server';
import { createClient } from "@/lib/supabase/server";

/**
 * Pronunciation Analysis Endpoint
 * 
 * Uses SpeechSuper API to analyze Mandarin pronunciation, tones, and accent accuracy.
 * 
 * TODO: Set up SpeechSuper integration:
 * 1. Add SPEECHSUPER_API_KEY to environment variables
 * 2. Configure API endpoints for tone analysis
 * 3. Review SpeechSuper documentation for Mandarin-specific features
 * 
 * Expected request body:
 * {
 *   "audioData": "base64-encoded audio or audio URL",
 *   "referenceText": "Expected Chinese text",
 *   "analysisType": "tone|pronunciation|fluency|overall"
 * }
 */
export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const body = await req.json();
    const { audioData, referenceText, analysisType } = body;

    if (!audioData || !referenceText) {
      return NextResponse.json(
        { error: "Audio data and reference text are required" },
        { status: 400 }
      );
    }

    // Check for pronunciation provider API key
    if (!process.env.AZURE_SPEECH_KEY && !process.env.SPEECHSUPER_API_KEY) {
      return NextResponse.json(
        { error: "No pronunciation provider configured. Please set AZURE_SPEECH_KEY or SPEECHSUPER_API_KEY" },
        { status: 400 }
      );
    }

    // Determine provider (prefer Azure, fallback to SpeechSuper)
    const provider = process.env.AZURE_SPEECH_KEY ? 'azure' : 'speechsuper';

    try {
      const { analyzePronunciation } = await import("@/lib/pronunciation");
      
      // Convert base64 audio data to buffer
      let audioBuffer: ArrayBuffer;
      if (typeof audioData === 'string') {
        // Assume it's base64
        audioBuffer = Buffer.from(audioData, 'base64').buffer;
      } else {
        audioBuffer = audioData as ArrayBuffer;
      }

      const result = await analyzePronunciation(
        audioBuffer,
        referenceText,
        {
          provider,
          language: 'zh-CN',
        }
      );

      // Store pronunciation results in user_progress if lesson_id is provided
      // (This would be passed in the request body in a real implementation)

      return NextResponse.json({
        success: true,
        data: result,
      });
    } catch (error) {
      console.error("[Pronunciation Analyze] Error:", error);
      
      // Return placeholder if API fails (for development)
      if (process.env.NODE_ENV === 'development') {
        console.warn("[Pronunciation Analyze] Using placeholder data due to error");
        return NextResponse.json({
          success: true,
          data: {
            overallScore: 78,
            pronunciationScore: 80,
            toneAccuracy: 75,
            fluencyScore: 80,
            detailedFeedback: [
              {
                character: "你",
                pinyin: "nǐ",
                toneScore: 85,
                pronunciationScore: 90,
                feedback: "Good pronunciation, tone slightly flat",
              },
            ],
            suggestions: [
              "Configure pronunciation provider API key for accurate analysis",
            ],
          },
        });
      }

      return NextResponse.json(
        { error: error instanceof Error ? error.message : "Failed to analyze pronunciation" },
        { status: 500 }
      );
    }

  } catch (error) {
    console.error("[v0] Pronunciation analysis error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
