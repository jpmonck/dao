import { isMastered, recordRadicalAnswer } from '@/lib/practice/local-progress';

export interface RadicalAnswerResult {
  xpEarned: number;
  /** True only when the answer earned mastery: spaced success, not one hit. */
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
    const xpEarned = isCorrect ? 10 : 0;
    // One correct answer used to flip this to true, because the side bar
    // treated `mastery >= 90` as mastered and one answer was 100%. The verdict
    // now comes from the record's spaced evidence.
    const masteryUpdated = isMastered(local.radical);

    return { xpEarned, masteryUpdated, saved: local.saved };
  }
}
