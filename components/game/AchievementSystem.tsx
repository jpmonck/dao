'use client';

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Trophy, Award, Target, Zap, Flame, BookOpen, Star, TrendingUp, Users, Share2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

export interface Achievement {
  id: string;
  name: string;
  description: string;
  category: 'consistency' | 'mastery' | 'exploration' | 'milestone';
  tier: 'bronze' | 'silver' | 'gold' | 'platinum';
  icon: string;
  xpReward: number;
  progress?: {
    current: number;
    required: number;
    percentage: number;
  };
  unlocked_at?: string;
}

const ACHIEVEMENT_DEFINITIONS: Omit<Achievement, 'progress' | 'unlocked_at'>[] = [
  // Consistency Achievements
  { id: 'streak-7', name: '7-Day Streak', description: 'Practice for 7 consecutive days', category: 'consistency', tier: 'bronze', icon: '🔥', xpReward: 100 },
  { id: 'streak-30', name: 'Monthly Dedication', description: 'Practice for 30 consecutive days', category: 'consistency', tier: 'gold', icon: '🔥', xpReward: 500 },
  { id: 'streak-100', name: 'Practice Marathon', description: 'Practice for 100 consecutive days', category: 'consistency', tier: 'platinum', icon: '🔥', xpReward: 2000 },
  { id: 'daily-practice', name: 'Daily Habit', description: 'Complete practice session every day for a week', category: 'consistency', tier: 'silver', icon: '📅', xpReward: 200 },
  
  // Mastery Achievements
  { id: 'radical-expert', name: 'Radical Expert', description: 'Master 50 radicals', category: 'mastery', tier: 'gold', icon: '⭐', xpReward: 1000 },
  { id: 'perfect-session', name: 'Perfect Session', description: 'Get 100% accuracy in a practice session', category: 'mastery', tier: 'silver', icon: '🎯', xpReward: 300 },
  { id: 'speed-demon', name: 'Speed Demon', description: 'Complete 50 items in under 5 minutes', category: 'mastery', tier: 'gold', icon: '⚡', xpReward: 500 },
  { id: 'accuracy-master', name: 'Accuracy Master', description: 'Maintain 90%+ accuracy over 100 items', category: 'mastery', tier: 'platinum', icon: '🏆', xpReward: 1500 },
  
  // Exploration Achievements
  { id: 'story-weaver', name: 'Story Weaver', description: 'Create 10 mnemonic stories', category: 'exploration', tier: 'silver', icon: '📖', xpReward: 400 },
  { id: 'component-master', name: 'Component Master', description: 'Build 100 characters', category: 'exploration', tier: 'gold', icon: '🧩', xpReward: 800 },
  { id: 'mode-explorer', name: 'Mode Explorer', description: 'Try all practice modes', category: 'exploration', tier: 'bronze', icon: '🎮', xpReward: 150 },
  { id: 'writing-master', name: 'Writing Master', description: 'Practice writing 500 characters', category: 'exploration', tier: 'gold', icon: '✍️', xpReward: 1000 },
  
  // Milestone Achievements
  { id: 'first-100', name: 'First 100 Words', description: 'Learn your first 100 words', category: 'milestone', tier: 'bronze', icon: '📚', xpReward: 200 },
  { id: 'level-10', name: 'Level 10 Reached', description: 'Reach level 10', category: 'milestone', tier: 'silver', icon: '📈', xpReward: 500 },
  { id: 'all-radicals', name: 'All Radicals Mastered', description: 'Master all 50 essential radicals', category: 'milestone', tier: 'platinum', icon: '🌟', xpReward: 3000 },
  { id: 'xp-10000', name: 'XP Master', description: 'Earn 10,000 total XP', category: 'milestone', tier: 'gold', icon: '💎', xpReward: 2000 },
];

interface AchievementSystemProps {
  userId?: string;
  onAchievementUnlocked?: (achievement: Achievement) => void;
}

export function AchievementSystem({ userId, onAchievementUnlocked }: AchievementSystemProps) {
  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [filter, setFilter] = useState<'all' | Achievement['category']>('all');
  const [showUnlockedOnly, setShowUnlockedOnly] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadAchievements();
  }, [userId]);

  async function loadAchievements() {
    const supabase = createClient();
    
    try {
      // Load user's unlocked achievements
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { data: unlockedAchievements } = await supabase
        .from('user_achievements')
        .select('*')
        .eq('user_id', user.id);

      // Load user stats for progress calculation
      const { data: gameProgress, error: gameError } = await supabase
        .from('user_game_progress')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle(); // Use maybeSingle() to handle missing rows gracefully

      if (gameError) {
        console.error('Error loading game progress:', gameError);
      }

      const { data: radicalProgress, error: radicalError } = await supabase
        .from('user_radical_progress')
        .select('*')
        .eq('user_id', user.id);

      if (radicalError) {
        console.error('Error loading radical progress:', radicalError);
      }

      const { data: sessions } = await supabase
        .from('practice_sessions')
        .select('*')
        .eq('user_id', user.id);

      // Map achievements with progress
      const achievementsWithProgress: Achievement[] = ACHIEVEMENT_DEFINITIONS.map(def => {
        const unlocked = unlockedAchievements?.find(a => a.achievement_id === def.id);
        const progress = calculateProgress(def.id, gameProgress, radicalProgress || [], sessions || []);
        
        return {
          ...def,
          progress,
          unlocked_at: unlocked?.unlocked_at,
        };
      });

      setAchievements(achievementsWithProgress);
    } catch (error) {
      console.error('Error loading achievements:', error);
    } finally {
      setLoading(false);
    }
  }

  function calculateProgress(
    achievementId: string,
    gameProgress: any,
    radicalProgress: any[],
    sessions: any[]
  ): { current: number; required: number; percentage: number } {
    // Implementation depends on achievement type
    // This is a simplified version
    switch (achievementId) {
      case 'radical-expert':
        const mastered = radicalProgress?.filter(r => r.mastery_level >= 90).length || 0;
        return { current: mastered, required: 50, percentage: Math.min(100, (mastered / 50) * 100) };
      
      case 'level-10':
        const level = gameProgress?.current_level || 1;
        return { current: level, required: 10, percentage: Math.min(100, (level / 10) * 100) };
      
      case 'xp-10000':
        const xp = gameProgress?.total_xp || 0;
        return { current: xp, required: 10000, percentage: Math.min(100, (xp / 10000) * 100) };
      
      case 'streak-7':
        const streak = gameProgress?.daily_streak || 0;
        return { current: streak, required: 7, percentage: Math.min(100, (streak / 7) * 100) };
      
      default:
        return { current: 0, required: 1, percentage: 0 };
    }
  }

  const filteredAchievements = achievements.filter(ach => {
    if (filter !== 'all' && ach.category !== filter) return false;
    if (showUnlockedOnly && !ach.unlocked_at) return false;
    return true;
  });

  const unlockedCount = achievements.filter(a => a.unlocked_at).length;
  const totalCount = achievements.length;

  if (loading) {
    return (
      <div className="bg-white dark:bg-slate-800 rounded-xl p-8 shadow-lg text-center">
        <div className="text-gray-500">Loading achievements...</div>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl shadow-lg p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-2xl font-bold text-gray-800 dark:text-gray-200 flex items-center gap-2">
            <Trophy className="w-6 h-6 text-yellow-500" />
            Achievements
          </h2>
          <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
            {unlockedCount} / {totalCount} unlocked
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2 mb-6">
        <button
          onClick={() => setFilter('all')}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
            filter === 'all'
              ? 'bg-blue-500 text-white'
              : 'bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-gray-300'
          }`}
        >
          All
        </button>
        <button
          onClick={() => setFilter('consistency')}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
            filter === 'consistency'
              ? 'bg-blue-500 text-white'
              : 'bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-gray-300'
          }`}
        >
          Consistency
        </button>
        <button
          onClick={() => setFilter('mastery')}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
            filter === 'mastery'
              ? 'bg-blue-500 text-white'
              : 'bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-gray-300'
          }`}
        >
          Mastery
        </button>
        <button
          onClick={() => setFilter('exploration')}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
            filter === 'exploration'
              ? 'bg-blue-500 text-white'
              : 'bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-gray-300'
          }`}
        >
          Exploration
        </button>
        <button
          onClick={() => setFilter('milestone')}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
            filter === 'milestone'
              ? 'bg-blue-500 text-white'
              : 'bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-gray-300'
          }`}
        >
          Milestones
        </button>
        <button
          onClick={() => setShowUnlockedOnly(!showUnlockedOnly)}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
            showUnlockedOnly
              ? 'bg-green-500 text-white'
              : 'bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-gray-300'
          }`}
        >
          Unlocked Only
        </button>
      </div>

      {/* Achievement Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <AnimatePresence>
          {filteredAchievements.map((achievement) => (
            <AchievementCard
              key={achievement.id}
              achievement={achievement}
              onUnlock={onAchievementUnlocked}
            />
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}

function AchievementCard({ achievement, onUnlock }: { achievement: Achievement; onUnlock?: (a: Achievement) => void }) {
  const isUnlocked = !!achievement.unlocked_at;
  const tierColors = {
    bronze: 'from-orange-400 to-orange-600',
    silver: 'from-gray-300 to-gray-500',
    gold: 'from-yellow-400 to-yellow-600',
    platinum: 'from-purple-400 to-purple-600',
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className={`
        relative p-4 rounded-xl border-2 transition-all
        ${isUnlocked
          ? `bg-gradient-to-br ${tierColors[achievement.tier]} border-transparent text-white shadow-lg`
          : 'bg-white dark:bg-slate-800 border-gray-200 dark:border-gray-700 text-gray-800 dark:text-gray-200 opacity-60'
        }
      `}
    >
      {/* Icon */}
      <div className="text-4xl mb-3">{achievement.icon}</div>

      {/* Name */}
      <h3 className="font-bold text-lg mb-1">{achievement.name}</h3>

      {/* Description */}
      <p className={`text-sm mb-3 ${isUnlocked ? 'text-white/90' : 'text-gray-600 dark:text-gray-400'}`}>
        {achievement.description}
      </p>

      {/* Progress Bar */}
      {!isUnlocked && achievement.progress && (
        <div className="mb-2">
          <div className="flex justify-between text-xs mb-1">
            <span>{achievement.progress.current} / {achievement.progress.required}</span>
            <span>{Math.round(achievement.progress.percentage)}%</span>
          </div>
          <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2">
            <motion.div
              className="bg-blue-500 h-2 rounded-full"
              initial={{ width: 0 }}
              animate={{ width: `${achievement.progress.percentage}%` }}
              transition={{ duration: 0.5 }}
            />
          </div>
        </div>
      )}

      {/* XP Reward */}
      <div className={`flex items-center gap-1 text-xs ${isUnlocked ? 'text-white/80' : 'text-gray-500'}`}>
        <Zap className="w-3 h-3" />
        <span>{achievement.xpReward} XP</span>
      </div>

      {/* Unlocked Badge */}
      {isUnlocked && (
        <div className="absolute top-2 right-2">
          <Award className="w-5 h-5 text-white" />
        </div>
      )}
    </motion.div>
  );
}

