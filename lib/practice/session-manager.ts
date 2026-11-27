/**
 * Practice Session Manager
 * 
 * Handles practice session lifecycle, statistics tracking, and performance analytics
 */

import { createClient } from '@/lib/supabase/client';
import { AchievementChecker } from '@/lib/game/achievement-checker';

export interface SessionStats {
  correct: number;
  total: number;
  streak: number;
  accuracy: number;
  startTime: number;
  duration: number; // in seconds
  itemsPerMinute: number;
  mode: string;
}

export interface SessionAnalytics {
  sessionId: string;
  stats: SessionStats;
  xpEarned: number;
  levelProgress: {
    before: number;
    after: number;
    xpGained: number;
  };
  achievementsUnlocked: string[];
}

export class PracticeSessionManager {
  private supabase = createClient();
  private achievementChecker = new AchievementChecker();
  private currentSession: {
    userId: string;
    mode: string;
    startTime: number;
    stats: {
      correct: number;
      total: number;
      streak: number;
      maxStreak: number;
    };
  } | null = null;

  /**
   * Start a new practice session
   */
  async startSession(userId: string, mode: string): Promise<string> {
    const sessionId = `session-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    this.currentSession = {
      userId,
      mode,
      startTime: Date.now(),
      stats: {
        correct: 0,
        total: 0,
        streak: 0,
        maxStreak: 0,
      },
    };

    return sessionId;
  }

  /**
   * Record an answer
   */
  recordAnswer(isCorrect: boolean): void {
    if (!this.currentSession) return;

    this.currentSession.stats.total++;
    if (isCorrect) {
      this.currentSession.stats.correct++;
      this.currentSession.stats.streak++;
      this.currentSession.stats.maxStreak = Math.max(
        this.currentSession.stats.maxStreak,
        this.currentSession.stats.streak
      );
    } else {
      this.currentSession.stats.streak = 0;
    }
  }

  /**
   * End the current session and save results
   */
  async endSession(): Promise<SessionAnalytics | null> {
    if (!this.currentSession) return null;

    const duration = (Date.now() - this.currentSession.startTime) / 1000;
    const accuracy = this.currentSession.stats.total > 0
      ? (this.currentSession.stats.correct / this.currentSession.stats.total) * 100
      : 0;
    const itemsPerMinute = duration > 0
      ? (this.currentSession.stats.total / duration) * 60
      : 0;

    const stats: SessionStats = {
      correct: this.currentSession.stats.correct,
      total: this.currentSession.stats.total,
      streak: this.currentSession.stats.maxStreak,
      accuracy,
      startTime: this.currentSession.startTime,
      duration,
      itemsPerMinute,
      mode: this.currentSession.mode,
    };

    // Calculate XP earned
    const xpEarned = this.calculateXP(stats);

    // Get user's current game progress
    const { data: gameProgress } = await this.supabase
      .from('user_game_progress')
      .select('*')
      .eq('user_id', this.currentSession.userId)
      .single();

    const levelBefore = gameProgress?.current_level || 1;
    const xpBefore = gameProgress?.total_xp || 0;

    // Save session to database
    const sessionId = await this.saveSession(this.currentSession.userId, stats, xpEarned);

    // Update game progress
    await this.updateGameProgress(this.currentSession.userId, xpEarned);

    // Check achievements
    await this.achievementChecker.checkSessionAchievements(
      this.currentSession.userId,
      {
        correct: stats.correct,
        total: stats.total,
        accuracy,
        duration,
        mode: this.currentSession.mode,
      }
    );

    // Get updated level
    const { data: updatedProgress } = await this.supabase
      .from('user_game_progress')
      .select('current_level')
      .eq('user_id', this.currentSession.userId)
      .single();

    const levelAfter = updatedProgress?.current_level || levelBefore;

    const analytics: SessionAnalytics = {
      sessionId,
      stats,
      xpEarned,
      levelProgress: {
        before: levelBefore,
        after: levelAfter,
        xpGained: xpEarned,
      },
      achievementsUnlocked: [], // Will be populated by achievement checker
    };

    // Reset session
    this.currentSession = null;

    return analytics;
  }

  /**
   * Calculate XP earned from session
   */
  private calculateXP(stats: SessionStats): number {
    let xp = 0;

    // Base XP per correct answer
    xp += stats.correct * 10;

    // Accuracy bonus
    if (stats.accuracy >= 100) {
      xp += 50; // Perfect session bonus
    } else if (stats.accuracy >= 90) {
      xp += 30;
    } else if (stats.accuracy >= 80) {
      xp += 15;
    }

    // Streak bonus
    if (stats.streak >= 10) {
      xp += 20; // Long streak bonus
    }

    // Speed bonus
    if (stats.itemsPerMinute >= 10 && stats.total >= 20) {
      xp += 25; // Speed bonus
    }

    // Combo multiplier
    const comboMultiplier = Math.min(1 + (stats.streak / 20), 2); // Up to 2x
    xp = Math.floor(xp * comboMultiplier);

    return xp;
  }

  /**
   * Save session to database
   */
  private async saveSession(userId: string, stats: SessionStats, xpEarned: number): Promise<string> {
    const { data, error } = await this.supabase
      .from('practice_sessions')
      .insert({
        user_id: userId,
        session_type: stats.mode,
        correct_answers: stats.correct,
        total_questions: stats.total,
        accuracy_percentage: stats.accuracy,
        duration_seconds: stats.duration,
        items_per_minute: stats.itemsPerMinute,
        max_streak: stats.streak,
        xp_earned: xpEarned,
        session_date: new Date().toISOString(),
      })
      .select('id')
      .single();

    if (error) {
      console.error('Error saving session:', error);
      return `session-${Date.now()}`;
    }

    return data.id;
  }

  /**
   * Update game progress with XP
   */
  private async updateGameProgress(userId: string, xpEarned: number): Promise<void> {
    const { data: gameProgress } = await this.supabase
      .from('user_game_progress')
      .select('total_xp, current_level, daily_streak')
      .eq('user_id', userId)
      .single();

    if (!gameProgress) {
      // Initialize game progress if it doesn't exist
      await this.supabase
        .from('user_game_progress')
        .insert({
          user_id: userId,
          total_xp: xpEarned,
          current_level: 1,
          daily_streak: 1,
        });
      return;
    }

    const newTotalXP = gameProgress.total_xp + xpEarned;
    const newLevel = this.calculateLevel(newTotalXP);

    // Update daily streak
    const lastPracticeDate = new Date();
    lastPracticeDate.setHours(0, 0, 0, 0);
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // Simple streak logic (in production, check last practice date)
    const newStreak = gameProgress.daily_streak + 1;

    await this.supabase
      .from('user_game_progress')
      .update({
        total_xp: newTotalXP,
        current_level: newLevel,
        daily_streak: newStreak,
      })
      .eq('user_id', userId);

    // Check level achievements
    if (newLevel > gameProgress.current_level) {
      await this.achievementChecker.checkLevelAchievements(userId, newLevel);
    }

    // Check streak achievements
    await this.achievementChecker.checkStreakAchievements(userId, newStreak);
  }

  /**
   * Calculate level from total XP
   */
  private calculateLevel(totalXP: number): number {
    let level = 1;
    while (totalXP >= 100 * Math.pow(level, 1.5)) {
      level++;
    }
    return Math.min(level, 100);
  }

  /**
   * Get session history with analytics
   */
  async getSessionHistory(userId: string, limit: number = 10) {
    const { data, error } = await this.supabase
      .from('practice_sessions')
      .select('*')
      .eq('user_id', userId)
      .order('session_date', { ascending: false })
      .limit(limit);

    if (error) {
      console.error('Error fetching session history:', error);
      return [];
    }

    return data || [];
  }

  /**
   * Get performance analytics
   */
  async getPerformanceAnalytics(userId: string) {
    const { data: sessions } = await this.supabase
      .from('practice_sessions')
      .select('*')
      .eq('user_id', userId)
      .order('session_date', { ascending: false })
      .limit(100);

    if (!sessions || sessions.length === 0) {
      return {
        averageAccuracy: 0,
        totalSessions: 0,
        totalPracticeTime: 0,
        improvementTrend: [],
        weaknessAreas: [],
      };
    }

    const totalSessions = sessions.length;
    const averageAccuracy = sessions.reduce((sum, s) => sum + (s.accuracy_percentage || 0), 0) / totalSessions;
    const totalPracticeTime = sessions.reduce((sum, s) => sum + (s.duration_seconds || 0), 0);

    // Calculate improvement trend (last 10 sessions)
    const recentSessions = sessions.slice(0, 10).reverse();
    const improvementTrend = recentSessions.map(s => ({
      date: s.session_date,
      accuracy: s.accuracy_percentage || 0,
    }));

    // Identify weakness areas (modes with lowest accuracy)
    const modeStats: Record<string, { total: number; correct: number }> = {};
    sessions.forEach(s => {
      const mode = s.session_type || 'unknown';
      if (!modeStats[mode]) {
        modeStats[mode] = { total: 0, correct: 0 };
      }
      modeStats[mode].total += s.total_questions || 0;
      modeStats[mode].correct += s.correct_answers || 0;
    });

    const weaknessAreas = Object.entries(modeStats)
      .map(([mode, stats]) => ({
        mode,
        accuracy: stats.total > 0 ? (stats.correct / stats.total) * 100 : 0,
      }))
      .sort((a, b) => a.accuracy - b.accuracy)
      .slice(0, 3);

    return {
      averageAccuracy,
      totalSessions,
      totalPracticeTime,
      improvementTrend,
      weaknessAreas,
    };
  }
}

