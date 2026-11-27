/**
 * Learning Path Manager
 * 
 * Manages user progression through the curriculum
 */

import { ProficiencyLevel, getCurriculumStage, getNextLevel, getTotalHoursToLevel } from './structure';
import { createClient } from '@/lib/supabase/client';
import type { SupabaseClient } from '@supabase/supabase-js';

export interface UserProgress {
  currentLevel: ProficiencyLevel;
  currentObjectiveId: string | null;
  completedObjectives: string[];
  totalHoursStudied: number;
  streakDays: number;
  learningGoals: string[];
  preferredPersonality: string | null;
}

export interface PathRecommendation {
  nextObjective: string;
  recommendedPersonality: string;
  estimatedHours: number;
  reason: string;
}

export class LearningPathManager {
  private supabase: SupabaseClient;

  constructor(supabaseClient?: SupabaseClient) {
    // Use provided client or create a new one (for client-side use)
    this.supabase = supabaseClient || createClient();
  }

  /**
   * Get user's current learning path
   */
  async getUserPath(userId: string): Promise<UserProgress | null> {
    const { data, error } = await this.supabase
      .from('user_learning_path')
      .select('*')
      .eq('user_id', userId)
      .single();

    // If no data exists (PGRST 116 = not found), initialize
    if (error && error.code === 'PGRST116') {
      return this.initializeUserPath(userId);
    }

    // If other error, log it but try to initialize anyway
    if (error) {
      console.error('Error fetching user path:', {
        message: error.message,
        code: error.code,
        userId,
      });
      return this.initializeUserPath(userId);
    }

    if (!data) {
      return this.initializeUserPath(userId);
    }

    return {
      currentLevel: data.current_level as ProficiencyLevel,
      currentObjectiveId: data.current_objective_id,
      completedObjectives: data.completed_objectives || [],
      totalHoursStudied: data.total_hours_studied || 0,
      streakDays: data.streak_days || 0,
      learningGoals: data.learning_goals || [],
      preferredPersonality: data.preferred_personality,
    };
  }

  /**
   * Initialize learning path for new user
   */
  async initializeUserPath(userId: string): Promise<UserProgress> {
    const defaultPath: UserProgress = {
      currentLevel: 'absolute-beginner',
      currentObjectiveId: null, // Start with null - will be set when objectives exist
      completedObjectives: [],
      totalHoursStudied: 0,
      streakDays: 0,
      learningGoals: [],
      preferredPersonality: null,
    };

    // Check if path already exists first
    const { data: existing } = await this.supabase
      .from('user_learning_path')
      .select('id')
      .eq('user_id', userId)
      .single();

    if (existing) {
      // Path already exists, return default
      return defaultPath;
    }

    // Try to find first available objective
    const { data: firstObjective } = await this.supabase
      .from('learning_objectives')
      .select('objective_id')
      .order('order_index', { ascending: true })
      .limit(1)
      .single();

    const objectiveId = firstObjective?.objective_id || null;

    const { data, error } = await this.supabase
      .from('user_learning_path')
      .insert({
        user_id: userId,
        current_level: defaultPath.currentLevel,
        current_objective_id: objectiveId, // Use found objective or null
        completed_objectives: [],
        learning_goals: [],
      })
      .select()
      .single();

    if (error) {
      // Log full error details
      console.error('Error initializing user path:', {
        message: error.message,
        code: error.code,
        details: error.details,
        hint: error.hint,
        userId,
      });
      // Don't throw - return default path anyway
    }

    return {
      ...defaultPath,
      currentObjectiveId: objectiveId,
    };
  }

  /**
   * Get recommended next steps
   */
  async getRecommendations(userId: string): Promise<PathRecommendation[]> {
    const progress = await this.getUserPath(userId);
    if (!progress) return [];

    const stage = getCurriculumStage(progress.currentLevel);
    const recommendations: PathRecommendation[] = [];

    // Find next incomplete objective
    for (const objective of stage.objectives) {
      if (!progress.completedObjectives.includes(objective.id)) {
        // Check if prerequisites are met
        const prereqsMet = objective.prerequisites.every(prereq =>
          progress.completedObjectives.includes(prereq)
        );

        if (prereqsMet) {
          recommendations.push({
            nextObjective: objective.id,
            recommendedPersonality: this.recommendPersonality(objective, progress),
            estimatedHours: objective.estimatedHours,
            reason: `Next step in ${progress.currentLevel} level: ${objective.title}`,
          });
          break; // Return first available objective
        }
      }
    }

    return recommendations;
  }

  /**
   * Mark objective as completed
   */
  async completeObjective(
    userId: string,
    objectiveId: string,
    score?: number,
    timeSpentMinutes?: number
  ): Promise<boolean> {
    // Record completion
    const { error: completionError } = await this.supabase
      .from('objective_completions')
      .upsert({
        user_id: userId,
        objective_id: objectiveId,
        score,
        time_spent_minutes: timeSpentMinutes,
        completed_at: new Date().toISOString(),
      }, {
        onConflict: 'user_id,objective_id',
      });

    if (completionError) {
      console.error('Error recording completion:', completionError);
      return false;
    }

    // Update learning path
    const progress = await this.getUserPath(userId);
    if (!progress) return false;

    const updatedCompleted = [...progress.completedObjectives, objectiveId];
    const stage = getCurriculumStage(progress.currentLevel);

    // Check if all objectives in current level are completed
    const allCompleted = stage.objectives.every(obj =>
      updatedCompleted.includes(obj.id)
    );

    let newLevel = progress.currentLevel;
    let nextObjectiveId = progress.currentObjectiveId;

    if (allCompleted) {
      const nextLevel = getNextLevel(progress.currentLevel);
      if (nextLevel) {
        newLevel = nextLevel;
        const nextStage = getCurriculumStage(nextLevel);
        if (nextStage.objectives.length > 0) {
          nextObjectiveId = nextStage.objectives[0].id;
        }
      }
    } else {
      // Find next incomplete objective in current level
      for (const obj of stage.objectives) {
        if (!updatedCompleted.includes(obj.id)) {
          const prereqsMet = obj.prerequisites.every(prereq =>
            updatedCompleted.includes(prereq)
          );
          if (prereqsMet) {
            nextObjectiveId = obj.id;
            break;
          }
        }
      }
    }

    // Update path
    const { error: updateError } = await this.supabase
      .from('user_learning_path')
      .update({
        current_level: newLevel,
        current_objective_id: nextObjectiveId,
        completed_objectives: updatedCompleted,
        total_hours_studied: (progress.totalHoursStudied || 0) + (timeSpentMinutes || 0) / 60,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', userId);

    return !updateError;
  }

  /**
   * Get progress percentage for current level
   */
  async getLevelProgress(userId: string): Promise<number> {
    const progress = await this.getUserPath(userId);
    if (!progress) return 0;

    const stage = getCurriculumStage(progress.currentLevel);
    const completed = stage.objectives.filter(obj =>
      progress.completedObjectives.includes(obj.id)
    ).length;

    return (completed / stage.objectives.length) * 100;
  }

  /**
   * Get overall progress to fluency
   */
  async getOverallProgress(userId: string): Promise<{
    currentLevel: ProficiencyLevel;
    progressPercent: number;
    hoursStudied: number;
    hoursToFluency: number;
    nextMilestone: string;
  }> {
    const progress = await this.getUserPath(userId);
    if (!progress) {
      return {
        currentLevel: 'absolute-beginner',
        progressPercent: 0,
        hoursStudied: 0,
        hoursToFluency: getTotalHoursToLevel('fluent'),
        nextMilestone: 'Master Pinyin System',
      };
    }

    const totalHoursToFluency = getTotalHoursToLevel('fluent');
    const progressPercent = (progress.totalHoursStudied / totalHoursToFluency) * 100;

    const stage = getCurriculumStage(progress.currentLevel);
    const nextMilestone = stage.milestones[0] || 'Continue learning';

    return {
      currentLevel: progress.currentLevel,
      progressPercent: Math.min(progressPercent, 100),
      hoursStudied: progress.totalHoursStudied,
      hoursToFluency: totalHoursToFluency,
      nextMilestone,
    };
  }

  /**
   * Recommend personality based on objective and user preferences
   */
  private recommendPersonality(
    objective: { id: string; title: string; skills: string[] },
    progress: UserProgress
  ): string {
    // Use preferred if set
    if (progress.preferredPersonality) {
      return progress.preferredPersonality;
    }

    // Recommend based on objective type
    if (objective.title.includes('Business') || objective.title.includes('Professional')) {
      return 'business-professional';
    }
    if (objective.title.includes('Culture') || objective.title.includes('Traditional')) {
      return 'cultural-guide';
    }
    if (objective.title.includes('Grammar')) {
      return 'grammar-expert';
    }
    if (progress.currentLevel === 'absolute-beginner' || progress.currentLevel === 'beginner') {
      return 'patient-mentor';
    }

    return 'friendly-coach';
  }
}

