/**
 * Lexicon Seeding API
 * 
 * Seeds vocabulary into database using DeepSeek
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { LexiconSeeder } from '@/lib/lexicon/seeder';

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
    const { type, tier, count, words } = body;

    const seeder = new LexiconSeeder();
    let entries;

    if (type === 'survival') {
      entries = await seeder.seedSurvivalVocabulary();
    } else if (type === 'tier') {
      entries = await seeder.seedTierVocabulary(
        (tier || 1) as 1 | 2 | 3,
        count || 500
      );
    } else if (type === 'batch' && words) {
      entries = await seeder.seedVocabularyBatch(words, (tier || 1) as 1 | 2 | 3);
    } else {
      return NextResponse.json(
        { error: 'Invalid type. Use: survival, tier, or batch' },
        { status: 400 }
      );
    }

    // Save to database
    const { error: insertError } = await supabase
      .from('chinese_lexicon')
      .insert(entries.map(entry => ({
        simplified: entry.simplified,
        traditional: entry.traditional,
        pinyin: entry.pinyin,
        pinyin_tones: entry.pinyin_tones,
        english_definitions: entry.english_definitions,
        hsk_level: entry.hsk_level,
        frequency_rank: entry.frequency_rank,
        word_type: entry.word_type,
        radical: entry.radical,
        stroke_count: entry.stroke_count,
        components: entry.components,
        example_sentences: entry.example_sentences,
        cultural_notes: entry.cultural_notes,
        tier: entry.tier,
      })));

    if (insertError) {
      console.error('[Lexicon Seed] Database error:', insertError);
      return NextResponse.json(
        { error: 'Failed to save to database', details: insertError.message },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      count: entries.length,
      entries: entries.slice(0, 5), // Return sample
    });
  } catch (error) {
    console.error('[Lexicon Seed] Error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to seed lexicon' },
      { status: 500 }
    );
  }
}

