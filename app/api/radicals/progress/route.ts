/**
 * Radical Progress API
 * 
 * Tracks user progress on individual radicals
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { GameProgressionEngine } from '@/lib/game/progression';

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { radicalId, isCorrect } = body;

    // Get or create radical progress
    const { data: existingProgress } = await supabase
      .from('user_radical_progress')
      .select('*')
      .eq('user_id', user.id)
      .eq('radical_id', radicalId)
      .single();

    const now = new Date();
    const lastPracticed = existingProgress?.last_practiced 
      ? new Date(existingProgress.last_practiced)
      : null;
    const daysSincePractice = lastPracticed
      ? Math.floor((now.getTime() - lastPracticed.getTime()) / (1000 * 60 * 60 * 24))
      : 999;

    const newTimesPracticed = (existingProgress?.times_practiced || 0) + 1;
    const newTimesCorrect = (existingProgress?.times_correct || 0) + (isCorrect ? 1 : 0);
    const newTimesIncorrect = (existingProgress?.times_incorrect || 0) + (isCorrect ? 0 : 1);

    const masteryScore = GameProgressionEngine.calculateMasteryScore(
      newTimesCorrect,
      newTimesIncorrect,
      lastPracticed,
      daysSincePractice
    );

    const updateData = {
      times_practiced: newTimesPracticed,
      times_correct: newTimesCorrect,
      times_incorrect: newTimesIncorrect,
      mastery_level: masteryScore,
      strength_score: masteryScore / 100,
      last_practiced: now.toISOString(),
      first_mastered_at: masteryScore >= 100 && !existingProgress?.first_mastered_at
        ? now.toISOString()
        : existingProgress?.first_mastered_at,
    };

    let progress;
    if (existingProgress) {
      const { data } = await supabase
        .from('user_radical_progress')
        .update(updateData)
        .eq('user_id', user.id)
        .eq('radical_id', radicalId)
        .select()
        .single();
      progress = data;
    } else {
      const { data } = await supabase
        .from('user_radical_progress')
        .insert({
          user_id: user.id,
          radical_id: radicalId,
          ...updateData,
        })
        .select()
        .single();
      progress = data;
    }

    // Award XP for practice
    const xpEarned = GameProgressionEngine.calculateXP('radical_practice_correct', isCorrect);

    return NextResponse.json({
      success: true,
      progress,
      xpEarned,
      masteryScore,
    });
  } catch (error) {
    console.error('[Radical Progress] Error:', error);
    return NextResponse.json(
      { error: 'Failed to update radical progress' },
      { status: 500 }
    );
  }
}

