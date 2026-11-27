import { createClient } from '@/lib/supabase/client';
import { PracticeSessionManager } from '@/lib/practice/session-manager';
import { AchievementChecker } from '@/lib/game/achievement-checker';

export class RadicalPracticeManager {
  private supabase = createClient();
  private sessionManager = new PracticeSessionManager();
  private achievementChecker = new AchievementChecker();
  private currentSessionId: string | null = null;

  /**
   * Start a practice session for a radical
   */
  async startSession(radicalId: string, userId: string, mode: string): Promise<string> {
    const sessionId = await this.sessionManager.startSession(userId, mode);
    this.currentSessionId = sessionId;
    return sessionId;
  }

  /**
   * Record a practice answer
   */
  async recordAnswer(
    radicalId: string,
    userId: string,
    isCorrect: boolean
  ): Promise<{ xpEarned: number; masteryUpdated: boolean }> {
    // Record in session
    this.sessionManager.recordAnswer(isCorrect);

    // Update radical progress
    const { data: progress } = await this.supabase
      .from('user_radical_progress')
      .select('*')
      .eq('user_id', userId)
      .eq('radical_id', radicalId)
      .single();

    const timesPracticed = (progress?.times_practiced || 0) + 1;
    const timesCorrect = isCorrect
      ? (progress?.times_correct || 0) + 1
      : (progress?.times_correct || 0);
    const timesIncorrect = !isCorrect
      ? (progress?.times_incorrect || 0) + 1
      : (progress?.times_incorrect || 0);

    // Calculate mastery level
    const accuracy = timesPracticed > 0 ? (timesCorrect / timesPracticed) * 100 : 0;
    const masteryLevel = Math.min(100, Math.round(accuracy));

    // Calculate XP (10 base + streak bonus)
    const xpEarned = isCorrect ? 10 : 0;

    // Update or insert progress
    if (progress) {
      await this.supabase
        .from('user_radical_progress')
        .update({
          mastery_level: masteryLevel,
          times_practiced: timesPracticed,
          times_correct: timesCorrect,
          times_incorrect: timesIncorrect,
          last_practiced: new Date().toISOString(),
        })
        .eq('user_id', userId)
        .eq('radical_id', radicalId);
    } else {
      await this.supabase
        .from('user_radical_progress')
        .insert({
          user_id: userId,
          radical_id: radicalId,
          mastery_level: masteryLevel,
          times_practiced: timesPracticed,
          times_correct: timesCorrect,
          times_incorrect: timesIncorrect,
          last_practiced: new Date().toISOString(),
        });
    }

    // Check if mastery reached
    const masteryUpdated = masteryLevel >= 90 && (!progress || progress.mastery_level < 90);

    return { xpEarned, masteryUpdated };
  }

  /**
   * End practice session
   */
  async endSession(): Promise<any> {
    if (!this.currentSessionId) return null;
    const analytics = await this.sessionManager.endSession();
    this.currentSessionId = null;
    return analytics;
  }

  /**
   * Get radical progress
   */
  async getProgress(radicalId: string, userId: string) {
    const { data } = await this.supabase
      .from('user_radical_progress')
      .select('*')
      .eq('user_id', userId)
      .eq('radical_id', radicalId)
      .single();

    return data || {
      mastery_level: 0,
      times_practiced: 0,
      times_correct: 0,
      times_incorrect: 0,
    };
  }
}

