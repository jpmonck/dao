/**
 * Character Search API
 * 
 * Search and retrieve characters from the database
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function GET(req: NextRequest) {
  try {
    const supabase = await createClient();
    
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const searchParams = req.nextUrl.searchParams;
    const query = searchParams.get('q');
    const tier = searchParams.get('tier');
    const hskLevel = searchParams.get('hsk_level');
    const limit = parseInt(searchParams.get('limit') || '50');

    let queryBuilder = supabase
      .from('characters')
      .select(`
        *,
        character_definitions(*),
        character_components(*),
        character_learning_aids(*)
      `)
      .limit(limit);

    if (query) {
      queryBuilder = queryBuilder.ilike('character', `%${query}%`);
    }

    if (tier) {
      // Tier-based filtering logic
      if (tier === '1') {
        queryBuilder = queryBuilder.or('hsk_level.lte.2,frequency_rank.lte.2500');
      } else if (tier === '2') {
        queryBuilder = queryBuilder.or('hsk_level.lte.4,frequency_rank.lte.7500');
      } else if (tier === '3') {
        queryBuilder = queryBuilder.or('hsk_level.lte.6,frequency_rank.lte.15000');
      }
    }

    if (hskLevel) {
      queryBuilder = queryBuilder.eq('hsk_level', parseInt(hskLevel));
    }

    const { data, error } = await queryBuilder.order('frequency_rank', { ascending: true });

    if (error) {
      throw error;
    }

    return NextResponse.json({
      success: true,
      count: data?.length || 0,
      characters: data,
    });
  } catch (error) {
    console.error('[Character Search] Error:', error);
    return NextResponse.json(
      { error: 'Failed to search characters' },
      { status: 500 }
    );
  }
}

