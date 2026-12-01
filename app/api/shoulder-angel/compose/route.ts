/**
 * Shoulder Angel - Composition Assistant API
 * 
 * Provides real-time suggestions for composing Chinese messages
 */

import { NextRequest, NextResponse } from 'next/server';
import { CompositionAssistant } from '@/lib/shoulder-angel/composition-assistant';
import type { Platform } from '@/lib/shoulder-angel/core';
import { clientAddress, createRateLimiter, RATE_LIMITED_MESSAGE } from '@/lib/api/rate-limit';
import { readJsonObject } from '@/lib/api/request-body';

/**
 * Anonymous by design (the extension works without an account) and reachable
 * by a paid model. Composition is a bursty interaction, so the window is
 * slightly wider than analysis, but still bounded.
 */
const limiter = createRateLimiter({ limit: 30, windowMs: 10 * 60_000 });

/** One message being drafted. The assistant returns rewrites, not summaries. */
const MAX_COMPOSE_CHARS = 1_000;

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
    if (text.length > MAX_COMPOSE_CHARS) {
      return NextResponse.json(
        { error: `Text must be at most ${MAX_COMPOSE_CHARS} characters` },
        { status: 400 }
      );
    }

    const assistant = new CompositionAssistant();
    /**
     * `context` is spread, so it must be a plain object of known shape: an
     * array, a string or a spoofed `platform` key would otherwise reach the
     * prompt builder as something it did not expect.
     */
    const safeContext =
      context && typeof context === 'object' && !Array.isArray(context)
        ? { ...context, platform: platformOf(platform) }
        : { platform: platformOf(platform) };
    const suggestions = await assistant.getSuggestions(text, safeContext);

    return NextResponse.json({
      success: true,
      suggestions: suggestions.map(s => ({
        improved: s.improved,
        reason: s.reason,
        type: s.type,
      })),
    });
  } catch (error) {
    console.error('[Shoulder Angel] Error:', error);
    return NextResponse.json(
      { error: 'Failed to analyze composition' },
      { status: 500 }
    );
  }
}

