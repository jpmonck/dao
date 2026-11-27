/**
 * Shoulder Angel - Message Analysis API
 * 
 * Analyzes incoming messages for cultural context and meaning
 */

import { NextRequest, NextResponse } from 'next/server';
import { MessageAnalyzer } from '@/lib/shoulder-angel/message-analyzer';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { text, platform = 'general', context } = body;

    if (!text) {
      return NextResponse.json(
        { error: 'Text is required' },
        { status: 400 }
      );
    }

    const analyzer = new MessageAnalyzer();
    const analysis = await analyzer.analyzeIncoming(text, platform as any, context);

    return NextResponse.json({
      success: true,
      analysis: {
        sentiment: analysis.sentiment,
        culturalSubtext: analysis.culturalSubtext,
        slangTerms: analysis.slangTerms,
        urgency: analysis.urgency,
        formalityLevel: analysis.formalityLevel,
        suggestions: analysis.suggestions,
      },
    });
  } catch (error) {
    console.error('[Shoulder Angel] Error:', error);
    return NextResponse.json(
      { error: 'Failed to analyze message' },
      { status: 500 }
    );
  }
}

