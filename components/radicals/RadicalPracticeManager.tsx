import { createClient } from '@/lib/supabase/client';
import { PracticeSessionManager } from '@/lib/practice/session-manager';
import { recordRadicalAnswer } from '@/lib/practice/local-progress';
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
    // The session id is local bookkeeping; no account is required to practise.
    const sessionId = await this.sessionManager.startSession(userId || 'local', mode);
    this.currentSessionId = sessionId;
    return sessionId;
  }

  /**
   * Record a practice answer.
   *
   * The browser record is written first and is the one this method reports.
   * The account row is a best-effort copy: a signed-out learner has none, and
   * an unreachable service must not undo an answer that is already saved.
   */
  async recordAnswer(
    radicalId: string,
    userId: string,
    isCorrect: boolean
  ): Promise<{ xpEarned: number; masteryUpdated: boolean }> {
    // Record in session
    this.sessionManager.recordAnswer(isCorrect);

    // Local first — this is the record that survives a reload.
    const local = recordRadicalAnswer(radicalId, isCorrect);
    const masteryLevel = local.radical?.mastery ?? 0;
    // Calculate XP (10 base + streak bonus)
    const xpEarned = isCorrect ? 10 : 0;
    const masteryUpdated = masteryLevel >= 90 && local.radical?.practiced === 1;

    if (!userId) {
      return { xpEarned, masteryUpdated };
    }

    try {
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
    } catch {
      // The browser record is already saved; a failed copy is not a lost answer.
    }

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

