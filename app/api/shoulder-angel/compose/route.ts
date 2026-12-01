/**
 * Shoulder Angel - Composition Assistant API
 * 
 * Provides real-time suggestions for composing Chinese messages
 */

import { NextRequest, NextResponse } from 'next/server';
import { CompositionAssistant } from '@/lib/shoulder-angel/composition-assistant';
import type { Platform } from '@/lib/shoulder-angel/core';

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
    const body = await req.json();
    const { text, platform = 'general', context } = body;

    if (!text) {
      return NextResponse.json(
        { error: 'Text is required' },
        { status: 400 }
      );
    }

    const assistant = new CompositionAssistant();
    const suggestions = await assistant.getSuggestions(text, {
      platform: platformOf(platform),
      ...context,
    });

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

