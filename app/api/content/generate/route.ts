/**
 * Content Generation API
 * 
 * Generates learning content on demand
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { ContentGenerator } from '@/lib/content-engine/generator';
import { BulkContentGenerator } from '@/lib/content-engine/bulk-generator';

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    
    // Verify authentication
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const body = await req.json();
    const { type, config, bulk } = body;

    if (bulk) {
      // Bulk generation
      const bulkGenerator = new BulkContentGenerator();
      
      let content;
      if (config?.level === 'absolute_beginner') {
        content = await bulkGenerator.generateFoundationContent();
      } else {
        content = await bulkGenerator.generateRapidExpansionContent();
      }

      return NextResponse.json({
        success: true,
        count: content.length,
        content: content.slice(0, 10), // Return sample
      });
    } else {
      // Single content generation
      const generator = new ContentGenerator();
      
      let content;
      if (type === 'conversation') {
        content = await generator.generateConversation(config);
      } else if (type === 'vocabulary') {
        content = await generator.generateVocabularySet(
          config.theme,
          config.level,
          config.count
        );
      } else if (type === 'reading') {
        content = await generator.generateReadingMaterial(config);
      } else {
        return NextResponse.json(
          { error: 'Invalid content type' },
          { status: 400 }
        );
      }

      return NextResponse.json({
        success: true,
        content,
      });
    }
  } catch (error) {
    console.error('[Content Generation] Error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to generate content' },
      { status: 500 }
    );
  }
}

