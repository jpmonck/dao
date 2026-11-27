/**
 * Character Prioritization Engine
 * 
 * Determines learning priority based on frequency, HSK level, and usage
 */

export type CharacterTier = 1 | 2 | 3 | 4;

export interface CharacterPriority {
  character: string;
  tier: CharacterTier;
  priority_score: number;
  reasons: string[];
}

export interface PrioritizationConfig {
  tier1_threshold: number; // Top N most frequent
  tier2_threshold: number;
  tier3_threshold: number;
  hsk_weight: number;
  frequency_weight: number;
  usage_weight: number;
}

export const DEFAULT_CONFIG: PrioritizationConfig = {
  tier1_threshold: 2500, // Essential core
  tier2_threshold: 7500, // Fluency expansion
  tier3_threshold: 15000, // Mastery layer
  hsk_weight: 0.4,
  frequency_weight: 0.4,
  usage_weight: 0.2,
};

export class CharacterPrioritizer {
  private config: PrioritizationConfig;

  constructor(config?: Partial<PrioritizationConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Calculate priority score for character
   */
  calculatePriorityScore(character: {
    hsk_level?: number;
    frequency_rank?: number;
    usage_count?: number;
  }): number {
    const { hsk_weight, frequency_weight, usage_weight } = this.config;

    // HSK score (higher level = lower priority, but still important)
    const hskScore = character.hsk_level
      ? (7 - Math.min(character.hsk_level, 6)) / 6
      : 0;

    // Frequency score (lower rank = higher priority)
    const frequencyScore = character.frequency_rank
      ? 1 / (1 + character.frequency_rank / 1000)
      : 0;

    // Usage score (normalized)
    const usageScore = character.usage_count
      ? Math.min(character.usage_count / 1000, 1)
      : 0;

    return (
      hskScore * hsk_weight +
      frequencyScore * frequency_weight +
      usageScore * usage_weight
    );
  }

  /**
   * Determine tier for character
   */
  determineTier(
    frequencyRank?: number,
    hskLevel?: number
  ): CharacterTier {
    if (!frequencyRank && !hskLevel) return 4;

    // Tier 1: Essential core
    if (hskLevel && hskLevel <= 2) return 1;
    if (frequencyRank && frequencyRank <= this.config.tier1_threshold) return 1;

    // Tier 2: Fluency expansion
    if (hskLevel && hskLevel <= 4) return 2;
    if (frequencyRank && frequencyRank <= this.config.tier2_threshold) return 2;

    // Tier 3: Mastery layer
    if (hskLevel && hskLevel <= 6) return 3;
    if (frequencyRank && frequencyRank <= this.config.tier3_threshold) return 3;

    // Tier 4: Complete set
    return 4;
  }

  /**
   * Get prioritization reasons
   */
  getPrioritizationReasons(
    character: {
      hsk_level?: number;
      frequency_rank?: number;
      usage_count?: number;
    }
  ): string[] {
    const reasons: string[] = [];

    if (character.hsk_level) {
      reasons.push(`HSK ${character.hsk_level} level`);
    }

    if (character.frequency_rank) {
      if (character.frequency_rank <= 100) {
        reasons.push('Top 100 most frequent');
      } else if (character.frequency_rank <= 1000) {
        reasons.push('Top 1000 most frequent');
      } else if (character.frequency_rank <= 2500) {
        reasons.push('Top 2500 most frequent');
      }
    }

    if (character.usage_count && character.usage_count > 100) {
      reasons.push('High usage in platform');
    }

    return reasons;
  }

  /**
   * Prioritize character
   */
  prioritizeCharacter(character: {
    character: string;
    hsk_level?: number;
    frequency_rank?: number;
    usage_count?: number;
  }): CharacterPriority {
    const tier = this.determineTier(character.frequency_rank, character.hsk_level);
    const priority_score = this.calculatePriorityScore(character);
    const reasons = this.getPrioritizationReasons(character);

    return {
      character: character.character,
      tier,
      priority_score,
      reasons,
    };
  }
}

