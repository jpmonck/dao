import { NextRequest, NextResponse } from 'next/server';
import { createClient } from "@/lib/supabase/server";

/**
 * AI Analysis Endpoint
 * 
 * Uses DeepSeek-reasoner to analyze user progress and provide personalized recommendations.
 * 
 * TODO: Install Mastra and configure DeepSeek-reasoner:
 * 1. Set up DEEPSEEK_REASONER_API_KEY environment variable
 * 2. Configure Mastra agent with reasoning capabilities
 * 
 * Expected request body:
 * {
 *   "analysisType": "progress|weaknesses|recommendations",
 *   "userId": "uuid"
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
    const { analysisType } = body;

    // Fetch user progress data
    const { data: progressData } = await supabase
      .from("user_progress")
      .select(`
        *,
        lessons:lesson_id (
          title,
          level,
          speaking_style,
          lesson_type
        )
      `)
      .eq("user_id", user.id);

    const { data: profile } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .single();

    // Check for API key
    if (!process.env.DEEPSEEK_API_KEY && !process.env.DEEPSEEK_REASONER_API_KEY) {
      console.warn('[AI Analyze] DEEPSEEK_API_KEY not configured, using placeholder');
      return NextResponse.json({
        success: true,
        data: {
          overallProgress: {
            level: profile?.current_level || "beginner",
            completionRate: progressData?.length || 0,
            strengths: ["Consistent practice", "Good tone recognition"],
            weaknesses: ["Needs more conversation practice", "Formal style needs work"],
          },
          recommendations: [
            {
              type: "lesson",
              title: "Business Mandarin Fundamentals",
              reason: "To improve formal speaking skills",
              priority: "high",
            },
          ],
          nextSteps: [
            "Configure DEEPSEEK_API_KEY to enable AI-powered analysis",
          ],
        },
      });
    }

    // Get recent conversation sessions
    const { data: recentSessions } = await supabase
      .from("conversation_sessions")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(10);

    // Create reasoning agent
    const { createReasoningAgent } = await import("@/lib/mastra/reasoning-agent");
    const reasoner = createReasoningAgent();

    // Perform analysis
    const analysis = await reasoner.analyze({
      profile,
      progressData: progressData || [],
      recentSessions: recentSessions || [],
    }, analysisType);

    // Parse and format response
    let formattedAnalysis;
    if (typeof analysis === 'string') {
      // If response is a string, try to parse it
      try {
        formattedAnalysis = JSON.parse(analysis);
      } catch {
        // Fallback to structured format
        formattedAnalysis = {
          overallProgress: {
            level: profile?.current_level || "beginner",
            completionRate: progressData?.length || 0,
            strengths: [],
            weaknesses: [],
          },
          recommendations: [],
          nextSteps: [analysis],
        };
      }
    } else {
      formattedAnalysis = analysis;
    }

    return NextResponse.json({
      success: true,
      data: formattedAnalysis,
    });

  } catch (error) {
    console.error("[v0] AI Analysis error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
