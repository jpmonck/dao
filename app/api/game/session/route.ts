/**
 * Practice Session API
 * 
 * Handles practice session completion and game state updates
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { GameEngine } from '@/lib/game/GameEngine';

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { type, duration, accuracy, itemsCompleted, radicalsPracticed, charactersPracticed } = body;

    const gameEngine = new GameEngine(user.id);
    
    const result = await gameEngine.completePracticeSession({
      type,
      duration,
      accuracy,
      itemsCompleted,
      radicalsPracticed,
      charactersPracticed,
    });

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error('[Practice Session] Error:', error);
    return NextResponse.json(
      { error: 'Failed to complete session' },
      { status: 500 }
    );
  }
}

