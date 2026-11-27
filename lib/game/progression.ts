/**
 * Game Progression Engine
 * 
 * Handles XP, leveling, achievements, and unlocks
 */

export interface LevelConfig {
  level: number;
  xpRequired: number;
  unlocks: string[];
  badge?: string;
}

export const LEVEL_CONFIGS: LevelConfig[] = [
  { level: 1, xpRequired: 0, unlocks: ['basic_radicals'], badge: 'beginner_explorer' },
  { level: 2, xpRequired: 100, unlocks: ['radical_variants', 'character_builder'], badge: 'radical_learner' },
  { level: 3, xpRequired: 300, unlocks: ['intermediate_radicals', 'tone_training'], badge: 'radical_student' },
  { level: 4, xpRequired: 600, unlocks: ['advanced_radicals', 'story_creator'], badge: 'radical_apprentice' },
  { level: 5, xpRequired: 1000, unlocks: ['expert_radicals', 'daily_challenges'], badge: 'radical_adept' },
  { level: 6, xpRequired: 1500, unlocks: ['character_combinations', 'writing_practice'], badge: 'radical_practitioner' },
  { level: 7, xpRequired: 2200, unlocks: ['complex_characters', 'speed_mode'], badge: 'radical_scholar' },
  { level: 8, xpRequired: 3000, unlocks: ['story_sharing', 'social_features'], badge: 'radical_expert' },
  { level: 9, xpRequired: 4000, unlocks: ['advanced_writing', 'custom_challenges'], badge: 'radical_master' },
  { level: 10, xpRequired: 5000, unlocks: ['all_features', 'mastery_mode'], badge: 'radical_grandmaster' },
];

export interface XPReward {
  action: string;
  baseXP: number;
  bonusMultiplier?: number;
}

export const XP_REWARDS: Record<string, XPReward> = {
  radical_practice_correct: { action: 'Correct radical recognition', baseXP: 10 },
  radical_practice_incorrect: { action: 'Incorrect attempt', baseXP: 2 },
  radical_mastered: { action: 'Radical mastered (100%)', baseXP: 50 },
  character_built: { action: 'Character built from radicals', baseXP: 15 },
  daily_streak: { action: 'Daily streak maintained', baseXP: 20 },
  daily_challenge_complete: { action: 'Daily challenge completed', baseXP: 100 },
  achievement_unlocked: { action: 'Achievement unlocked', baseXP: 25 },
  perfect_session: { action: 'Perfect practice session (100%)', baseXP: 30 },
};

export class GameProgressionEngine {
  /**
   * Calculate XP for an action
   */
  static calculateXP(action: string, isCorrect: boolean = true, streakBonus: number = 0): number {
    const reward = XP_REWARDS[action];
    if (!reward) return 0;

    let xp = reward.baseXP;

    // Streak bonus
    if (streakBonus > 0) {
      xp += Math.floor(streakBonus / 5) * 5; // +5 XP per 5 streak
    }

    // Perfect streak bonus
    if (streakBonus >= 10) {
      xp += 10;
    }

    return isCorrect ? xp : Math.floor(xp * 0.2); // 20% for incorrect
  }

  /**
   * Calculate level from total XP
   */
  static calculateLevel(totalXP: number): number {
    for (let i = LEVEL_CONFIGS.length - 1; i >= 0; i--) {
      if (totalXP >= LEVEL_CONFIGS[i].xpRequired) {
        return LEVEL_CONFIGS[i].level;
      }
    }
    return 1;
  }

  /**
   * Get XP needed for next level
   */
  static getXPForNextLevel(currentLevel: number): number {
    const nextLevel = LEVEL_CONFIGS.find(l => l.level === currentLevel + 1);
    return nextLevel ? nextLevel.xpRequired : 0;
  }

  /**
   * Get XP progress to next level
   */
  static getXPProgress(currentXP: number, currentLevel: number): {
    current: number;
    required: number;
    percentage: number;
  } {
    const required = this.getXPForNextLevel(currentLevel);
    const current = currentXP - LEVEL_CONFIGS[currentLevel - 1].xpRequired;
    const percentage = required > 0 ? (current / (required - LEVEL_CONFIGS[currentLevel - 1].xpRequired)) * 100 : 100;

    return {
      current,
      required: required - LEVEL_CONFIGS[currentLevel - 1].xpRequired,
      percentage: Math.min(100, Math.max(0, percentage)),
    };
  }

  /**
   * Get unlocks for a level
   */
  static getUnlocks(level: number): string[] {
    const config = LEVEL_CONFIGS.find(l => l.level === level);
    return config ? config.unlocks : [];
  }

  /**
   * Check if feature is unlocked
   */
  static isFeatureUnlocked(userLevel: number, unlockedFeatures: string[], feature: string): boolean {
    // Check if explicitly unlocked
    if (unlockedFeatures.includes(feature)) return true;

    // Check level requirements
    for (const config of LEVEL_CONFIGS) {
      if (config.level <= userLevel && config.unlocks.includes(feature)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Calculate mastery score for a radical
   */
  static calculateMasteryScore(
    correct: number,
    incorrect: number,
    lastPracticed: Date | null,
    daysSincePractice: number
  ): number {
    const total = correct + incorrect;
    if (total === 0) return 0;

    const accuracy = correct / total;
    const baseScore = accuracy * 100;

    // Decay factor based on time since last practice
    const decayFactor = Math.max(0, 1 - daysSincePractice * 0.05); // 5% decay per day

    return Math.floor(baseScore * decayFactor);
  }
}

