/**
 * Spaced Repetition System (SRS) Engine
 * 
 * Implements SM-2 algorithm for intelligent review scheduling
 */

import { createClient } from '@/lib/supabase/client';

export interface SRSItem {
  id: string;
  radical_id?: string;
  word_id?: string;
  mastery_level: number; // 0-100
  ease_factor: number; // Default 2.5, adjusts based on performance
  interval_days: number; // Days until next review
  repetitions: number; // Consecutive correct answers
  last_reviewed: Date | null;
  next_review: Date | null;
  strength_score: number; // Calculated strength (0-100)
}

export interface ReviewSession {
  items: SRSItem[];
  newItems: number;
  reviewItems: number;
  totalItems: number;
}

export class SRSEngine {
  private supabase = createClient();

  /**
   * Calculate next review date using SM-2 algorithm
   */
  calculateNextReview(
    item: SRSItem,
    quality: number // 0-5: 0=again, 1=hard, 2=good, 3=easy, 4=perfect
  ): Partial<SRSItem> {
    let { ease_factor, interval_days, repetitions, mastery_level } = item;

    // Update ease factor based on quality
    ease_factor = Math.max(1.3, ease_factor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)));

    // Update mastery level
    mastery_level = Math.min(100, mastery_level + (quality * 5));

    if (quality < 3) {
      // Incorrect or hard - reset
      repetitions = 0;
      interval_days = 1;
      mastery_level = Math.max(0, mastery_level - 10);
    } else {
      // Correct
      repetitions += 1;

      if (repetitions === 1) {
        interval_days = 1;
      } else if (repetitions === 2) {
        interval_days = 6;
      } else {
        interval_days = Math.round(interval_days * ease_factor);
      }
    }

    const nextReview = new Date();
    nextReview.setDate(nextReview.getDate() + interval_days);

    // Calculate strength score (0-100)
    const strength_score = Math.min(100, mastery_level + (repetitions * 5) + (interval_days / 10));

    return {
      ease_factor,
      interval_days,
      repetitions,
      mastery_level,
      next_review: nextReview,
      strength_score,
      last_reviewed: new Date(),
    };
  }

  /**
   * Get items due for review
   */
  async getReviewSession(userId: string, maxItems: number = 20): Promise<ReviewSession> {
    const now = new Date();

    // Get items due for review
    const { data: reviewItems } = await this.supabase
      .from('user_radical_progress')
      .select('*')
      .eq('user_id', userId)
      .lte('next_review', now.toISOString())
      .order('next_review', { ascending: true })
      .limit(maxItems);

    // Get new items (never reviewed)
    const { data: newItems } = await this.supabase
      .from('user_radical_progress')
      .select('*')
      .eq('user_id', userId)
      .is('last_reviewed', null)
      .limit(Math.max(0, maxItems - (reviewItems?.length || 0)));

    const allItems: SRSItem[] = [
      ...(reviewItems || []).map(this.mapToSRSItem),
      ...(newItems || []).map(this.mapToSRSItem),
    ];

    return {
      items: allItems.slice(0, maxItems),
      newItems: newItems?.length || 0,
      reviewItems: reviewItems?.length || 0,
      totalItems: allItems.length,
    };
  }

  /**
   * Record review result
   */
  async recordReview(
    userId: string,
    itemId: string,
    quality: number
  ): Promise<void> {
    // Get current item
    const { data: item } = await this.supabase
      .from('user_radical_progress')
      .select('*')
      .eq('user_id', userId)
      .eq('radical_id', itemId)
      .single();

    if (!item) return;

    const srsItem: SRSItem = this.mapToSRSItem(item);
    const updates = this.calculateNextReview(srsItem, quality);

    // Update in database
    await this.supabase
      .from('user_radical_progress')
      .update({
        mastery_level: updates.mastery_level,
        ease_factor: updates.ease_factor,
        interval_days: updates.interval_days,
        repetitions: updates.repetitions,
        strength_score: updates.strength_score,
        last_reviewed: updates.last_reviewed?.toISOString(),
        next_review: updates.next_review?.toISOString(),
      })
      .eq('user_id', userId)
      .eq('radical_id', itemId);
  }

  /**
   * Get retention rate analytics
   */
  async getRetentionAnalytics(userId: string): Promise<{
    retentionRate: number;
    averageStrength: number;
    itemsDue: number;
    itemsOverdue: number;
    learningVelocity: number;
  }> {
    const now = new Date();
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    // Get all items
    const { data: allItems } = await this.supabase
      .from('user_radical_progress')
      .select('*')
      .eq('user_id', userId);

    if (!allItems || allItems.length === 0) {
      return {
        retentionRate: 0,
        averageStrength: 0,
        itemsDue: 0,
        itemsOverdue: 0,
        learningVelocity: 0,
      };
    }

    // Calculate retention rate (items reviewed in last week that are still strong)
    const recentlyReviewed = allItems.filter(
      item => item.last_reviewed && new Date(item.last_reviewed) >= weekAgo
    );
    const stillStrong = recentlyReviewed.filter(item => item.strength_score >= 70);
    const retentionRate = recentlyReviewed.length > 0
      ? (stillStrong.length / recentlyReviewed.length) * 100
      : 0;

    // Average strength
    const averageStrength = allItems.reduce((sum, item) => sum + (item.strength_score || 0), 0) / allItems.length;

    // Items due/overdue
    const itemsDue = allItems.filter(
      item => item.next_review && new Date(item.next_review) <= now
    ).length;

    const itemsOverdue = allItems.filter(
      item => item.next_review && new Date(item.next_review) < new Date(now.getTime() - 24 * 60 * 60 * 1000)
    ).length;

    // Learning velocity (new items mastered per week)
    const masteredThisWeek = allItems.filter(
      item => item.mastery_level >= 90 && item.last_reviewed && new Date(item.last_reviewed) >= weekAgo
    ).length;

    return {
      retentionRate,
      averageStrength,
      itemsDue,
      itemsOverdue,
      learningVelocity: masteredThisWeek,
    };
  }

  /**
   * Map database item to SRSItem
   */
  private mapToSRSItem(item: any): SRSItem {
    return {
      id: item.radical_id || item.word_id || item.id,
      radical_id: item.radical_id,
      word_id: item.word_id,
      mastery_level: item.mastery_level || 0,
      ease_factor: item.ease_factor || 2.5,
      interval_days: item.interval_days || 1,
      repetitions: item.repetitions || 0,
      last_reviewed: item.last_reviewed ? new Date(item.last_reviewed) : null,
      next_review: item.next_review ? new Date(item.next_review) : null,
      strength_score: item.strength_score || 0,
    };
  }

  /**
   * Detect fatigue and suggest break
   */
  async detectFatigue(userId: string): Promise<{
    isFatigued: boolean;
    recommendation: string;
  }> {
    const { data: recentSessions } = await this.supabase
      .from('practice_sessions')
      .select('*')
      .eq('user_id', userId)
      .order('session_date', { ascending: false })
      .limit(5);

    if (!recentSessions || recentSessions.length < 3) {
      return {
        isFatigued: false,
        recommendation: 'Continue practicing',
      };
    }

    // Check if accuracy is declining
    const accuracies = recentSessions.map(s => s.accuracy_percentage || 0);
    const recentAvg = accuracies.slice(0, 3).reduce((a, b) => a + b, 0) / 3;
    const earlierAvg = accuracies.slice(3).reduce((a, b) => a + b, 0) / Math.max(1, accuracies.length - 3);

    if (recentAvg < earlierAvg - 10) {
      return {
        isFatigued: true,
        recommendation: 'Your accuracy is declining. Consider taking a short break.',
      };
    }

    return {
      isFatigued: false,
      recommendation: 'Continue practicing',
    };
  }
}

