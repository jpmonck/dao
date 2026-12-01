import { NextRequest, NextResponse } from 'next/server';
import { createClient } from "@/lib/supabase/server";
import { createChatAgent } from "@/lib/mastra/chat-agent";
import { createRateLimiter, RATE_LIMITED_MESSAGE } from "@/lib/api/rate-limit";

/**
 * A model turn costs money and a signed-in account is free to create, so the
 * endpoint needs a spend ceiling that is not "one user". Thirty turns in ten
 * minutes is well past a real conversation lesson; a loop hits it in seconds.
 */
const limiter = createRateLimiter({ limit: 30, windowMs: 10 * 60_000 });

/**
 * AI Chat Endpoint
 * 
 * Handles conversational AI using DeepSeek-chat via Mastra agents.
 * 
 * Expected request body:
 * {
 *   "message": "user's message in Mandarin or English",
 *   "context": {
 *     "userLevel": "beginner|intermediate|advanced",
 *     "speakingStyle": "formal|casual|auntie|uncle|teen|business",
 *     "conversationHistory": [...previous messages]
 *   }
 * }
 */
export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    
    // Verify user authentication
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
    const { message, context } = body;

    if (!message) {
      return NextResponse.json(
        { error: "Message is required" },
        { status: 400 }
      );
    }

    // Validate context
    const userLevel = context?.userLevel || 'beginner';
    const speakingStyle = context?.speakingStyle || 'casual';
    const conversationHistory = context?.conversationHistory || [];

    // Check for API key
    if (!process.env.DEEPSEEK_API_KEY) {
      console.warn('[AI Chat] DEEPSEEK_API_KEY not configured, using placeholder');
      return NextResponse.json({
        success: true,
        data: {
          message: "你好！我是你的中文老师。(Nǐ hǎo! Wǒ shì nǐ de zhōngwén lǎoshī.)",
          translation: "Hello! I am your Chinese teacher.",
          audioKey: null,
          feedback: {
            suggestions: ["Configure DEEPSEEK_API_KEY to enable AI responses"],
            corrections: [],
          },
        },
      });
    }

    // Create chat agent
    const agent = createChatAgent({
      userLevel: userLevel as 'beginner' | 'intermediate' | 'advanced',
      speakingStyle: speakingStyle as 'formal' | 'casual' | 'auntie' | 'uncle' | 'teen' | 'business',
    });

    // Format conversation history
    const history = conversationHistory.map((msg: any) => ({
      role: msg.role === 'user' ? 'user' : 'assistant',
      content: msg.content || msg.message,
    }));

    // Get AI response
    const response = await agent.chat(message, history);

    return NextResponse.json({
      success: true,
      data: {
        message: response.text,
        translation: response.metadata?.translation,
        audioKey: null, // Will be generated via TTS endpoint
        feedback: response.metadata?.feedback || {
          suggestions: [],
          corrections: [],
        },
      },
    });

  } catch (error) {
    console.error("[AI Chat] Error:", error);
    return NextResponse.json(
      // A provider's message can carry account or upstream detail. Log it,
      // answer the learner with a sentence they can act on.
      { error: "The tutor could not answer just now. Try again in a moment." },
      { status: 500 }
    );
  }
}
