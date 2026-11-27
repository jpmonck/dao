/**
 * Game Progress API
 * 
 * Handles XP, leveling, and progress tracking
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { GameProgressionEngine } from '@/lib/game/progression';

export async function GET(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data: gameProgress } = await supabase
      .from('user_game_progress')
      .select('*')
      .eq('user_id', user.id)
      .single();

    if (!gameProgress) {
      // Initialize game progress
      const { data: newProgress } = await supabase
        .from('user_game_progress')
        .insert({
          user_id: user.id,
          current_level: 1,
          total_xp: 0,
          daily_streak: 0,
        })
        .select()
        .single();

      return NextResponse.json({ success: true, progress: newProgress });
    }

    const xpProgress = GameProgressionEngine.getXPProgress(
      gameProgress.total_xp,
      gameProgress.current_level
    );

    return NextResponse.json({
      success: true,
      progress: {
        ...gameProgress,
        xpProgress,
      },
    });
  } catch (error) {
    console.error('[Game Progress] Error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch progress' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { action, isCorrect, streakBonus = 0 } = body;

    // Calculate XP
    const xpEarned = GameProgressionEngine.calculateXP(action, isCorrect, streakBonus);

    // Get current progress
    const { data: currentProgress } = await supabase
      .from('user_game_progress')
      .select('*')
      .eq('user_id', user.id)
      .single();

    if (!currentProgress) {
      return NextResponse.json({ error: 'Progress not found' }, { status: 404 });
    }

    const newTotalXP = currentProgress.total_xp + xpEarned;
    const newLevel = GameProgressionEngine.calculateLevel(newTotalXP);
    const levelUp = newLevel > currentProgress.current_level;

    // Update progress
    const { data: updatedProgress } = await supabase
      .from('user_game_progress')
      .update({
        total_xp: newTotalXP,
        current_level: newLevel,
      })
      .eq('user_id', user.id)
      .select()
      .single();

    const xpProgress = GameProgressionEngine.getXPProgress(newTotalXP, newLevel);

    return NextResponse.json({
      success: true,
      xpEarned,
      levelUp,
      progress: {
        ...updatedProgress,
        xpProgress,
      },
    });
  } catch (error) {
    console.error('[Game Progress] Error:', error);
    return NextResponse.json(
      { error: 'Failed to update progress' },
      { status: 500 }
    );
  }
}

