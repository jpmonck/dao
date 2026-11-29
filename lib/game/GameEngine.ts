/**
 * Game Engine
 * 
 * Core game mechanics: XP calculation, leveling, achievements, streaks
 */

import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { createOptionalClient } from '../supabase/client';
import { readSupabaseConfig } from '../supabase/configured';
import { GameProgressionEngine } from './progression';
import { AchievementEngine } from './achievements';

export interface PracticeSessionData {
  type: string;
  duration: number; // seconds
  accuracy: number; // 0-100
  itemsCompleted: number;
  radicalsPracticed?: string[];
  charactersPracticed?: string[];
}

export interface SessionResult {
  xpEarned: number;
  newLevel: number | null;
  unlockedAchievements: Array<{
    id: string;
    name: string;
    tier: string;
  }>;
  streakUpdated: boolean;
}

export class GameEngine {
  private userId: string;
  /**
   * Null when this deployment has no account system — which is a supported
   * configuration, not an error. Every method below checks it and answers with
   * an empty result rather than throwing, so practice still counts locally.
   */
  private supabase: any;

  constructor(userId: string, supabaseUrl?: string, supabaseKey?: string) {
    this.userId = userId;
    if (supabaseUrl && supabaseKey) {
      this.supabase = createSupabaseClient(supabaseUrl, supabaseKey);
      return;
    }

    const config = readSupabaseConfig();
    if (!config) {
      this.supabase = null;
      return;
    }

    if (typeof window !== 'undefined') {
      // Client-side: the optional browser client (null if it cannot be built).
      this.supabase = createOptionalClient();
    } else {
      // Server-side: a plain client is enough; there is no session cookie to
      // refresh here and the caller has already resolved the user.
      this.supabase = createSupabaseClient(config.url, config.anonKey);
    }
  }

  /** Whether game progress can be persisted to an account at all. */
  get accountsAvailable(): boolean {
    return this.supabase !== null;
  }

  /**
   * Complete a practice session and update all game state
   */
  async completePracticeSession(sessionData: PracticeSessionData): Promise<SessionResult> {
    if (!this.supabase) {
      // Nothing to persist and no account to persist it to. The browser's own
      // progress stores already recorded the practice.
      return {
        xpEarned: 0,
        newLevel: null,
        unlockedAchievements: [],
        streakUpdated: false,
      };
    }

    // Calculate XP
    const xpEarned = this.calculateXP(sessionData);

    // Get current game state
    const { data: currentState } = await this.supabase
      .from('user_game_progress')
      .select('*')
      .eq('user_id', this.userId)
      .single();

    if (!currentState) {
      // Initialize game state
      await this.supabase
        .from('user_game_progress')
        .insert({
          user_id: this.userId,
          current_level: 1,
          total_xp: 0,
          daily_streak: 0,
        });
    }

    const newTotalXP = (currentState?.total_xp || 0) + xpEarned;
    const currentLevel = currentState?.current_level || 1;

    // Check for level up
    const newLevel = GameProgressionEngine.calculateLevel(newTotalXP);
    const levelUp = newLevel > currentLevel;

    // Update game progress
    await this.supabase
      .from('user_game_progress')
      .update({
        total_xp: newTotalXP,
        current_level: newLevel,
        last_active_date: new Date().toISOString().split('T')[0],
      })
      .eq('user_id', this.userId);

    // Update daily streak
    const streakUpdated = await this.updateStreak();

    // Record practice session
    await this.supabase
      .from('practice_sessions')
      .insert({
        user_id: this.userId,
        session_type: sessionData.type,
        duration_seconds: sessionData.duration,
        items_practiced: sessionData.itemsCompleted,
        correct_answers: Math.round((sessionData.accuracy / 100) * sessionData.itemsCompleted),
        total_questions: sessionData.itemsCompleted,
        xp_earned: xpEarned,
        started_at: new Date().toISOString(),
        completed_at: new Date().toISOString(),
      });

    // Check achievements
    const unlockedAchievements = await this.checkAchievements(
      newTotalXP,
      newLevel,
      currentState?.daily_streak || 0
    );

    return {
      xpEarned,
      newLevel: levelUp ? newLevel : null,
      unlockedAchievements,
      streakUpdated,
    };
  }

  /**
   * Calculate XP for a practice session
   */
  private calculateXP(sessionData: PracticeSessionData): number {
    const baseXP = sessionData.itemsCompleted * 10;
    const accuracyBonus = (sessionData.accuracy / 100) * sessionData.itemsCompleted * 5;
    const speedBonus = Math.max(0, (300 - sessionData.duration) / 60) * 2; // Bonus for fast completion
    const perfectBonus = sessionData.accuracy === 100 ? 30 : 0;

    return Math.round(baseXP + accuracyBonus + speedBonus + perfectBonus);
  }

  /**
   * Update daily streak
   */
  private async updateStreak(): Promise<boolean> {
    if (!this.supabase) return false;

    const today = new Date().toISOString().split('T')[0];

    const { data: currentState } = await this.supabase
      .from('user_game_progress')
      .select('daily_streak, last_active_date, longest_streak')
      .eq('user_id', this.userId)
      .single();

    if (!currentState) return false;

    const lastActive = currentState.last_active_date;
    const currentStreak = currentState.daily_streak || 0;
    const longestStreak = currentState.longest_streak || 0;

    let newStreak = currentStreak;

    if (lastActive === today) {
      // Already practiced today, no change
      return false;
    } else if (!lastActive) {
      // First time practicing
      newStreak = 1;
    } else {
      const lastDate = new Date(lastActive);
      const todayDate = new Date(today);
      const daysDiff = Math.floor((todayDate.getTime() - lastDate.getTime()) / (1000 * 60 * 60 * 24));

      if (daysDiff === 1) {
        // Consecutive day
        newStreak = currentStreak + 1;
      } else {
        // Streak broken
        newStreak = 1;
      }
    }

    await this.supabase
      .from('user_game_progress')
      .update({
        daily_streak: newStreak,
        longest_streak: Math.max(longestStreak, newStreak),
        last_active_date: today,
      })
      .eq('user_id', this.userId);

    return newStreak > currentStreak;
  }

  /**
   * Check for unlocked achievements
   */
  private async checkAchievements(
    totalXP: number,
    currentLevel: number,
    dailyStreak: number
  ): Promise<Array<{ id: string; name: string; tier: string }>> {
    if (!this.supabase) return [];

    // Get existing achievements
    const { data: existingAchievements } = await this.supabase
      .from('user_achievements')
      .select('achievement_type, achievement_tier')
      .eq('user_id', this.userId);

    const existingSet = new Set<string>(
      existingAchievements?.map((a: any) => `${a.achievement_type}_${a.achievement_tier}`) || []
    );

    const unlocked: Array<{ id: string; name: string; tier: string }> = [];

    // Check streak achievements
    const streakAchievement = AchievementEngine.checkAchievement(
      'daily_streak',
      dailyStreak,
      Array.from(existingSet)
    );
    if (streakAchievement && !existingSet.has(`daily_streak_${streakAchievement.tier}`)) {
      await this.supabase.from('user_achievements').insert({
        user_id: this.userId,
        achievement_type: streakAchievement.type,
        achievement_tier: streakAchievement.tier,
        achievement_name: streakAchievement.name,
        achievement_description: streakAchievement.description,
      });

      unlocked.push({
        id: streakAchievement.id,
        name: streakAchievement.name,
        tier: streakAchievement.tier,
      });
    }

    // Check level achievements (if level 5, 10, etc.)
    if (currentLevel >= 5 && !existingSet.has('level_5')) {
      unlocked.push({ id: 'level_5', name: 'Level 5 Master', tier: 'silver' });
    }
    if (currentLevel >= 10 && !existingSet.has('level_10')) {
      unlocked.push({ id: 'level_10', name: 'Level 10 Grandmaster', tier: 'gold' });
    }

    return unlocked;
  }

  /**
   * Get XP for a specific level
   */
  getXPForLevel(level: number): number {
    return GameProgressionEngine.getXPForNextLevel(level - 1);
  }

  /**
   * Get current game state
   */
  async getGameState() {
    if (!this.supabase) return null;

    const { data } = await this.supabase
      .from('user_game_progress')
      .select('*')
      .eq('user_id', this.userId)
      .single();

    if (!data) {
      // Initialize
      const { data: newData } = await this.supabase
        .from('user_game_progress')
        .insert({
          user_id: this.userId,
          current_level: 1,
          total_xp: 0,
          daily_streak: 0,
        })
        .select()
        .single();

      return newData;
    }

    return data;
  }
}

