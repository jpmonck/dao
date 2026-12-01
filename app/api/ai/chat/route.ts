import { NextRequest, NextResponse } from 'next/server';
import { createClient } from "@/lib/supabase/server";
import { readJsonObject } from "@/lib/api/request-body";
import { createChatAgent } from "@/lib/mastra/chat-agent";
import { createRateLimiter, RATE_LIMITED_MESSAGE } from "@/lib/api/rate-limit";

/**
 * A model turn costs money and a signed-in account is free to create, so the
 * endpoint needs a spend ceiling that is not "one user". Thirty turns in ten
 * minutes is well past a real conversation lesson; a loop hits it in seconds.
 */
const limiter = createRateLimiter({ limit: 30, windowMs: 10 * 60_000 });

/**
 * A single turn is a sentence or two of conversation. The caps are here rather
 * than in the prompt: history is resent on every turn, so an unbounded array
 * multiplies the provider bill on each message, and the learner's own browser
 * is not a trusted measure of "one turn".
 */
const MAX_MESSAGE_CHARS = 2_000;
const MAX_HISTORY_TURNS = 20;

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

    const body = await readJsonObject(req);
    if (!body) {
      return NextResponse.json({ error: "Body must be a JSON object" }, { status: 400 });
    }
    const { message } = body;

    if (typeof message !== "string" || message.trim().length === 0) {
      return NextResponse.json(
        { error: "Message is required" },
        { status: 400 }
      );
    }
    if (message.length > MAX_MESSAGE_CHARS) {
      return NextResponse.json(
        { error: `Message must be at most ${MAX_MESSAGE_CHARS} characters` },
        { status: 400 }
      );
    }

    // Validate context: it arrives as untyped JSON, so each field is narrowed
    // rather than cast — a string where an object was expected used to reach
    // the prompt builder as `undefined`-shaped data.
    const context =
      typeof body.context === "object" && body.context !== null && !Array.isArray(body.context)
        ? (body.context as Record<string, unknown>)
        : {};
    const userLevel = typeof context.userLevel === "string" ? context.userLevel : "beginner";
    const speakingStyle = typeof context.speakingStyle === "string" ? context.speakingStyle : "casual";
    const conversationHistory = Array.isArray(context.conversationHistory)
      ? context.conversationHistory.slice(-MAX_HISTORY_TURNS)
      : [];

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
    const history = conversationHistory
      .filter((msg): msg is Record<string, unknown> => typeof msg === 'object' && msg !== null)
      .map((msg) => ({
        role: msg.role === 'user' ? ('user' as const) : ('assistant' as const),
        content: String(msg.content ?? msg.message ?? '').slice(0, MAX_MESSAGE_CHARS),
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
