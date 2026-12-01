/**
 * Achievement Checker
 * 
 * Automatically checks and unlocks achievements based on user actions
 */

import { Flame, Gem, Sparkles, Star, Target, TrendingUp, Zap } from 'lucide-react';

import { createClient } from '@/lib/supabase/client';
import { Achievement } from '@/components/game/AchievementSystem';
import { triggerAchievementUnlock } from '@/components/game/AchievementToast';

export class AchievementChecker {
  private supabase = createClient();

  /**
   * Check achievements after a practice session
   */
  async checkSessionAchievements(userId: string, sessionData: {
    correct: number;
    total: number;
    accuracy: number;
    duration: number;
    mode: string;
  }) {
    // Perfect session
    if (sessionData.accuracy === 100 && sessionData.total >= 10) {
      await this.unlockAchievement(userId, 'perfect-session');
    }

    // Speed demon
    const itemsPerMinute = (sessionData.total / sessionData.duration) * 60;
    if (itemsPerMinute >= 10 && sessionData.total >= 50) {
      await this.unlockAchievement(userId, 'speed-demon');
    }

    // Mode explorer - check if user has tried all modes
    await this.checkModeExplorer(userId);
  }

  /**
   * Check achievements after radical mastery update
   */
  async checkRadicalAchievements(userId: string) {
    const { data: radicalProgress } = await this.supabase
      .from('user_radical_progress')
      .select('*')
      .eq('user_id', userId)
      .gte('mastery_level', 90);

    const masteredCount = radicalProgress?.length || 0;

    if (masteredCount >= 50) {
      await this.unlockAchievement(userId, 'radical-expert');
    }

    if (masteredCount >= 50) {
      await this.unlockAchievement(userId, 'all-radicals');
    }
  }

  /**
   * Check achievements after level up
   */
  async checkLevelAchievements(userId: string, newLevel: number) {
    if (newLevel >= 10) {
      await this.unlockAchievement(userId, 'level-10');
    }
  }

  /**
   * Check achievements after XP gain
   */
  async checkXPAchievements(userId: string, totalXP: number) {
    if (totalXP >= 10000) {
      await this.unlockAchievement(userId, 'xp-10000');
    }
  }

  /**
   * Check streak achievements
   */
  async checkStreakAchievements(userId: string, streak: number) {
    if (streak >= 7) {
      await this.unlockAchievement(userId, 'streak-7');
    }
    if (streak >= 30) {
      await this.unlockAchievement(userId, 'streak-30');
    }
    if (streak >= 100) {
      await this.unlockAchievement(userId, 'streak-100');
    }
  }

  /**
   * Unlock an achievement
   */
  private async unlockAchievement(userId: string, achievementId: string) {
    // Check if already unlocked
    const { data: existing } = await this.supabase
      .from('user_achievements')
      .select('*')
      .eq('user_id', userId)
      .eq('achievement_id', achievementId)
      .single();

    if (existing) {
      return; // Already unlocked
    }

    // Unlock achievement
    const { data, error } = await this.supabase
      .from('user_achievements')
      .insert({
        user_id: userId,
        achievement_id: achievementId,
        unlocked_at: new Date().toISOString(),
      });

    if (!error && data) {
      // Get achievement details and trigger toast
      const achievement = this.getAchievementDetails(achievementId);
      if (achievement) {
        triggerAchievementUnlock(achievement);
        
        // Award XP
        await this.awardXP(userId, achievement.xpReward);
      }
    }
  }

  /**
   * Get achievement details
   */
  private getAchievementDetails(achievementId: string): Achievement | null {
    const achievements: Record<string, Achievement> = {
      'streak-7': {
        id: 'streak-7',
        name: '7-Day Streak',
        description: 'Practice for 7 consecutive days',
        category: 'consistency',
        tier: 'bronze',
        icon: Flame,
        xpReward: 100,
      },
      'streak-30': {
        id: 'streak-30',
        name: 'Monthly Dedication',
        description: 'Practice for 30 consecutive days',
        category: 'consistency',
        tier: 'gold',
        icon: Flame,
        xpReward: 500,
      },
      'perfect-session': {
        id: 'perfect-session',
        name: 'Perfect Session',
        description: 'Get 100% accuracy in a practice session',
        category: 'mastery',
        tier: 'silver',
        icon: Target,
        xpReward: 300,
      },
      'speed-demon': {
        id: 'speed-demon',
        name: 'Speed Demon',
        description: 'Complete 50 items in under 5 minutes',
        category: 'mastery',
        tier: 'gold',
        icon: Zap,
        xpReward: 500,
      },
      'radical-expert': {
        id: 'radical-expert',
        name: 'Radical Expert',
        description: 'Master 50 radicals',
        category: 'mastery',
        tier: 'gold',
        icon: Star,
        xpReward: 1000,
      },
      'level-10': {
        id: 'level-10',
        name: 'Level 10 Reached',
        description: 'Reach level 10',
        category: 'milestone',
        tier: 'silver',
        icon: TrendingUp,
        xpReward: 500,
      },
      'all-radicals': {
        id: 'all-radicals',
        name: 'All Radicals Mastered',
        description: 'Master all 50 essential radicals',
        category: 'milestone',
        tier: 'platinum',
        icon: Sparkles,
        xpReward: 3000,
      },
      'xp-10000': {
        id: 'xp-10000',
        name: 'XP Master',
        description: 'Earn 10,000 total XP',
        category: 'milestone',
        tier: 'gold',
        icon: Gem,
        xpReward: 2000,
      },
    };

    return achievements[achievementId] || null;
  }

  /**
   * Award XP to user
   */
  private async awardXP(userId: string, xp: number) {
    const { data: gameProgress } = await this.supabase
      .from('user_game_progress')
      .select('total_xp, current_level')
      .eq('user_id', userId)
      .single();

    if (gameProgress) {
      const newTotalXP = gameProgress.total_xp + xp;
      const newLevel = this.calculateLevel(newTotalXP);

      await this.supabase
        .from('user_game_progress')
        .update({
          total_xp: newTotalXP,
          current_level: newLevel,
        })
        .eq('user_id', userId);

      // Check if level increased
      if (newLevel > gameProgress.current_level) {
        await this.checkLevelAchievements(userId, newLevel);
      }
    }
  }

  /**
   * Calculate level from total XP
   */
  private calculateLevel(totalXP: number): number {
    // Exponential leveling: Level N requires XP = 100 * N^1.5
    let level = 1;
    while (totalXP >= 100 * Math.pow(level, 1.5)) {
      level++;
    }
    return Math.min(level, 100); // Cap at level 100
  }

  /**
   * Check if user has tried all practice modes
   */
  private async checkModeExplorer(userId: string) {
    const { data: sessions } = await this.supabase
      .from('practice_sessions')
      .select('session_type')
      .eq('user_id', userId);

    const modes = new Set(sessions?.map(s => s.session_type) || []);
    const allModes = ['flashcards', 'builder', 'tones', 'writing', 'stories'];

    if (allModes.every(mode => modes.has(mode))) {
      await this.unlockAchievement(userId, 'mode-explorer');
    }
  }
}

