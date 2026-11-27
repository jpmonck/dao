/**
 * Real Content Processing API
 * 
 * Processes authentic materials into learning content
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { RealContentProcessor } from '@/lib/content-engine/processor';

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const body = await req.json();
    const { source, data } = body;

    const processor = new RealContentProcessor();
    
    let content;
    if (source === 'news') {
      content = await processor.processNewsArticle(data);
    } else if (source === 'social_media') {
      content = await processor.processSocialMediaPost(data);
    } else if (source === 'literature') {
      content = await processor.processLiterature(data);
    } else {
      return NextResponse.json(
        { error: 'Invalid source type' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      content,
    });
  } catch (error) {
    console.error('[Content Processing] Error:', error);
    return NextResponse.json(
      { error: 'Failed to process content' },
      { status: 500 }
    );
  }
}

