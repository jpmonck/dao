import { recordRadicalAnswer } from '@/lib/practice/local-progress';

export interface RadicalAnswerResult {
  xpEarned: number;
  masteryUpdated: boolean;
  /** False when this browser refused the write. The callers say so. */
  saved: boolean;
}

/**
 * Radical practice, recorded in this browser.
 *
 * The corpus is static content and progress is `dao.radicals.v1`; neither
 * needs an account. The old manager also wrote `user_radical_progress` and
 * `user_game_progress`, but those rows key a UUID radical id and the live
 * `learning_radicals` table is empty, so the copy could never land. A practice
 * answer now has exactly one record, and it survives a reload.
 */
export class RadicalPracticeManager {
  private currentSessionId: string | null = null;

  async startSession(radicalId: string, mode: string): Promise<string> {
    const sessionId = `local-${radicalId}-${mode}-${Date.now()}`;
    this.currentSessionId = sessionId;
    return sessionId;
  }

  async recordAnswer(radicalId: string, isCorrect: boolean): Promise<RadicalAnswerResult> {
    const local = recordRadicalAnswer(radicalId, isCorrect);
    const masteryLevel = local.radical?.mastery ?? 0;
    const xpEarned = isCorrect ? 10 : 0;
    const masteryUpdated = masteryLevel >= 90 && local.radical?.practiced === 1;

    return { xpEarned, masteryUpdated, saved: local.saved };
  }
}
