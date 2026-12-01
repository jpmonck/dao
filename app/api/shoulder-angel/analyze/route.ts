/**
 * Shoulder Angel - Message Analysis API
 * 
 * Analyzes incoming messages for cultural context and meaning
 */

import { NextRequest, NextResponse } from 'next/server';
import { MessageAnalyzer } from '@/lib/shoulder-angel/message-analyzer';
import type { Platform } from '@/lib/shoulder-angel/core';
import { clientAddress, createRateLimiter, RATE_LIMITED_MESSAGE } from '@/lib/api/rate-limit';
import { readJsonObject } from '@/lib/api/request-body';

/**
 * This route has no account check because the browser extension is usable
 * without one, and every call can reach a paid model. Twenty analyses in ten
 * minutes is far past reading a conversation.
 */
const limiter = createRateLimiter({ limit: 20, windowMs: 10 * 60_000 });

/**
 * A chat message being read for subtext is a paragraph, not a document. The
 * model is billed per token, so the ceiling is enforced here rather than hoped
 * for in the client that calls this.
 */
const MAX_ANALYSIS_CHARS = 2_000;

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

    const body = await readJsonObject(req);
    if (!body) {
      return NextResponse.json({ error: 'Body must be a JSON object' }, { status: 400 });
    }
    const { text, platform = 'general', context } = body;

    if (typeof text !== 'string' || text.trim().length === 0) {
      return NextResponse.json(
        { error: 'Text is required' },
        { status: 400 }
      );
    }
    if (text.length > MAX_ANALYSIS_CHARS) {
      return NextResponse.json(
        { error: `Text must be at most ${MAX_ANALYSIS_CHARS} characters` },
        { status: 400 }
      );
    }

    const analyzer = new MessageAnalyzer();
    /**
     * `context` is untyped JSON. Only the two fields the analyzer reads are
     * passed on, and only when they are strings, so a nested object cannot
     * reach the prompt as `[object Object]`.
     */
    const contextFields =
      typeof context === 'object' && context !== null && !Array.isArray(context)
        ? (context as Record<string, unknown>)
        : {};
    const asString = (value: unknown) => (typeof value === 'string' ? value : undefined);
    const analysis = await analyzer.analyzeIncoming(text, platformOf(platform), {
      relationship: asString(contextFields.relationship),
      situation: asString(contextFields.situation),
    });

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

