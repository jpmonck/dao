import { NextRequest, NextResponse } from 'next/server';
import { createClient } from "@/lib/supabase/server";
import { createRateLimiter, RATE_LIMITED_MESSAGE } from "@/lib/api/rate-limit";

/** Each reply speaks a new clip; sixty in ten minutes is a long conversation. */
const limiter = createRateLimiter({ limit: 60, windowMs: 10 * 60_000 });

/**
 * ElevenLabs Voice Generation Endpoint
 * 
 * Generates Beijing-accented Mandarin audio for phrases and lessons.
 * 
 * TODO: Set up ElevenLabs integration:
 * 1. Add ELEVENLABS_API_KEY to environment variables
 * 2. Select appropriate Chinese voice with Beijing accent
 * 3. npm install elevenlabs (if needed)
 * 
 * Expected request body:
 * {
 *   "text": "Chinese text to speak",
 *   "speakingStyle": "formal|casual|auntie|uncle|teen|business",
 *   "voiceId": "optional-specific-voice-id"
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

    const decision = limiter.check(user.id);
    if (!decision.ok) {
      return NextResponse.json(
        { error: RATE_LIMITED_MESSAGE },
        {
          status: 429,
          headers: {
            "Retry-After": String(decision.retryAfterSeconds),
            "Cache-Control": "no-store",
          },
        },
      );
    }

    const body = await req.json();
    const { text, speakingStyle, voiceId } = body;

    if (!text) {
      return NextResponse.json(
        { error: "Text is required" },
        { status: 400 }
      );
    }

    // Check for TTS provider API keys
    const hasElevenLabs = !!process.env.ELEVENLABS_API_KEY;
    const hasAzure = !!process.env.AZURE_SPEECH_KEY;

    if (!hasElevenLabs && !hasAzure) {
      return NextResponse.json(
        { error: "No TTS provider configured. Please set ELEVENLABS_API_KEY or AZURE_SPEECH_KEY" },
        { status: 400 }
      );
    }

    // Determine provider (prefer ElevenLabs, fallback to Azure)
    const provider = hasElevenLabs ? 'elevenlabs' : 'azure';

    try {
      const { generateSpeech } = await import("@/lib/tts");
      
      const result = await generateSpeech(text, {
        provider,
        speakingStyle: speakingStyle || 'casual',
        voiceId,
      });

      // TODO: Upload audio to storage (Vercel Blob, Supabase Storage, etc.)
      // For now, we'll return the audio buffer as base64
      // In production, upload to storage and return URL
      let audioUrl = '';
      if (result.audioBuffer) {
        // Convert to base64 data URL for immediate use
        const base64 = Buffer.from(result.audioBuffer).toString('base64');
        audioUrl = `data:audio/mpeg;base64,${base64}`;
      }

      return NextResponse.json({
        success: true,
        data: {
          audioUrl,
          text: result.text,
          speakingStyle: result.speakingStyle,
          duration: result.duration,
          provider: result.provider,
        },
      });
    } catch (error) {
      console.error("[Voice Generate] Error:", error);
      return NextResponse.json(
        { error: "The voice could not be generated just now. Try again in a moment." },
        { status: 500 }
      );
    }

  } catch (error) {
    console.error("[v0] Voice generation error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}