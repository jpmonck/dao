/**
 * Shoulder Angel - Message Analysis API
 * 
 * Analyzes incoming messages for cultural context and meaning
 */

import { NextRequest, NextResponse } from 'next/server';
import { MessageAnalyzer } from '@/lib/shoulder-angel/message-analyzer';
import type { Platform } from '@/lib/shoulder-angel/core';
import { clientAddress, createRateLimiter, RATE_LIMITED_MESSAGE } from '@/lib/api/rate-limit';

/**
 * This route has no account check because the browser extension is usable
 * without one, and every call can reach a paid model. Twenty analyses in ten
 * minutes is far past reading a conversation.
 */
const limiter = createRateLimiter({ limit: 20, windowMs: 10 * 60_000 });

/**
 * `body` is untyped JSON, so the platform arrives as `any` and a cast would
 * hide a typo. Narrow it at the boundary instead; anything else is `general`.
 */
function platformOf(value: unknown): Platform {
  switch (value) {
    case 'wechat':
    case 'douyin':
    case 'weibo':
    case 'xiaohongshu':
    case 'general':
      return value;
    default:
      return 'general';
  }
}

export async function POST(req: NextRequest) {
  try {
    const decision = limiter.check(clientAddress(req));
    if (!decision.ok) {
      return NextResponse.json(
        { error: RATE_LIMITED_MESSAGE },
        {
          status: 429,
          headers: {
            'Retry-After': String(decision.retryAfterSeconds),
            'Cache-Control': 'no-store',
          },
        },
      );
    }

    const body = await req.json();
    const { text, platform = 'general', context } = body;

    if (!text) {
      return NextResponse.json(
        { error: 'Text is required' },
        { status: 400 }
      );
    }

    const analyzer = new MessageAnalyzer();
    const analysis = await analyzer.analyzeIncoming(text, platformOf(platform), context);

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

