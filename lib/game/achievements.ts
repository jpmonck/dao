/**
 * Achievement System
 * 
 * Defines all achievements and their requirements
 */

export type AchievementTier = 'bronze' | 'silver' | 'gold' | 'platinum';

export interface Achievement {
  id: string;
  type: string;
  tier: AchievementTier;
  name: string;
  description: string;
  requirement: number;
  xpReward: number;
  icon?: string;
}

export const ACHIEVEMENTS: Achievement[] = [
  // Consistency Achievements
  {
    id: 'streak_7',
    type: 'daily_streak',
    tier: 'bronze',
    name: 'Week Warrior',
    description: 'Maintain a 7-day practice streak',
    requirement: 7,
    xpReward: 50,
  },
  {
    id: 'streak_30',
    type: 'daily_streak',
    tier: 'silver',
    name: 'Monthly Master',
    description: 'Maintain a 30-day practice streak',
    requirement: 30,
    xpReward: 200,
  },
  {
    id: 'streak_100',
    type: 'daily_streak',
    tier: 'gold',
    name: 'Centurion',
    description: 'Maintain a 100-day practice streak',
    requirement: 100,
    xpReward: 1000,
  },
  {
    id: 'streak_365',
    type: 'daily_streak',
    tier: 'platinum',
    name: 'Year Champion',
    description: 'Maintain a 365-day practice streak',
    requirement: 365,
    xpReward: 5000,
  },

  // Mastery Achievements
  {
    id: 'radicals_10',
    type: 'radical_mastery',
    tier: 'bronze',
    name: 'Radical Rookie',
    description: 'Master 10 radicals',
    requirement: 10,
    xpReward: 100,
  },
  {
    id: 'radicals_25',
    type: 'radical_mastery',
    tier: 'silver',
    name: 'Radical Adept',
    description: 'Master 25 radicals',
    requirement: 25,
    xpReward: 300,
  },
  {
    id: 'radicals_50',
    type: 'radical_mastery',
    tier: 'gold',
    name: 'Radical Master',
    description: 'Master all 50 essential radicals',
    requirement: 50,
    xpReward: 1000,
  },
  {
    id: 'radicals_perfect',
    type: 'radical_mastery',
    tier: 'platinum',
    name: 'Radical Perfectionist',
    description: 'Master all radicals with 100% accuracy',
    requirement: 50,
    xpReward: 2000,
  },

  // Accuracy Achievements
  {
    id: 'accuracy_80',
    type: 'accuracy',
    tier: 'bronze',
    name: 'Consistent Learner',
    description: 'Maintain 80% accuracy over 50 practices',
    requirement: 80,
    xpReward: 75,
  },
  {
    id: 'accuracy_90',
    type: 'accuracy',
    tier: 'silver',
    name: 'Precision Expert',
    description: 'Maintain 90% accuracy over 100 practices',
    requirement: 90,
    xpReward: 200,
  },
  {
    id: 'accuracy_95',
    type: 'accuracy',
    tier: 'gold',
    name: 'Master Precision',
    description: 'Maintain 95% accuracy over 200 practices',
    requirement: 95,
    xpReward: 500,
  },
  {
    id: 'accuracy_100',
    type: 'accuracy',
    tier: 'platinum',
    name: 'Perfect Score',
    description: 'Achieve 100% accuracy in a practice session',
    requirement: 100,
    xpReward: 1000,
  },

  // Speed Achievements
  {
    id: 'speed_10',
    type: 'speed',
    tier: 'bronze',
    name: 'Quick Learner',
    description: 'Answer 10 questions correctly in under 30 seconds',
    requirement: 10,
    xpReward: 50,
  },
  {
    id: 'speed_25',
    type: 'speed',
    tier: 'silver',
    name: 'Speed Demon',
    description: 'Answer 25 questions correctly in under 60 seconds',
    requirement: 25,
    xpReward: 150,
  },
  {
    id: 'speed_50',
    type: 'speed',
    tier: 'gold',
    name: 'Lightning Fast',
    description: 'Answer 50 questions correctly in under 90 seconds',
    requirement: 50,
    xpReward: 400,
  },
];

export class AchievementEngine {
  /**
   * Check if achievement should be unlocked
   */
  static checkAchievement(
    type: string,
    currentValue: number,
    existingAchievements: string[]
  ): Achievement | null {
    const relevantAchievements = ACHIEVEMENTS.filter(a => a.type === type);

    for (const achievement of relevantAchievements) {
      const achievementKey = `${achievement.type}_${achievement.tier}`;
      
      // Skip if already unlocked
      if (existingAchievements.includes(achievementKey)) continue;

      // Check if requirement met
      if (currentValue >= achievement.requirement) {
        return achievement;
      }
    }

    return null;
  }

  /**
   * Get all achievements for a type
   */
  static getAchievementsByType(type: string): Achievement[] {
    return ACHIEVEMENTS.filter(a => a.type === type);
  }

  /**
   * Get achievement by ID
   */
  static getAchievementById(id: string): Achievement | undefined {
    return ACHIEVEMENTS.find(a => a.id === id);
  }

  /**
   * Get tier color
   */
  static getTierColor(tier: AchievementTier): string {
    const colors = {
      bronze: '#cd7f32',
      silver: '#c0c0c0',
      gold: '#ffd700',
      platinum: '#e5e4e2',
    };
    return colors[tier];
  }
}

