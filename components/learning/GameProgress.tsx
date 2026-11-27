'use client';

import { motion } from 'framer-motion';
import { Trophy, Zap, Flame, Award, TrendingUp } from 'lucide-react';

interface GameProgressProps {
  progress: {
    currentLevel: number;
    totalXP: number;
    dailyStreak: number;
    xpProgress: {
      current: number;
      required: number;
      percentage: number;
    };
  };
  achievements?: Array<{
    id: string;
    name: string;
    tier: string;
    unlocked_at: string;
  }>;
  onLevelUp?: () => void;
}

export function GameProgress({ progress, achievements = [], onLevelUp }: GameProgressProps) {
  const { currentLevel, totalXP, dailyStreak, xpProgress } = progress;

  return (
    <div className="space-y-4">
      {/* Level Badge */}
      <motion.div
        initial={{ scale: 0.9 }}
        animate={{ scale: 1 }}
        className="bg-gradient-to-br from-blue-500 to-purple-600 rounded-xl p-6 text-white text-center shadow-lg"
      >
        <div className="text-4xl font-bold mb-1">Level {currentLevel}</div>
        <div className="text-sm opacity-90">Radical Master</div>
      </motion.div>

      {/* XP Progress */}
      <div className="bg-white dark:bg-slate-800 rounded-lg p-4 shadow">
        <div className="flex justify-between items-center mb-2">
          <span className="text-sm font-medium text-gray-700 dark:text-gray-300">XP Progress</span>
          <span className="text-sm font-bold text-blue-600 dark:text-blue-400">
            {xpProgress.current} / {xpProgress.required}
          </span>
        </div>
        <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-3 overflow-hidden">
          <motion.div
            className="bg-gradient-to-r from-blue-500 to-purple-600 h-3 rounded-full"
            initial={{ width: 0 }}
            animate={{ width: `${xpProgress.percentage}%` }}
            transition={{ duration: 1, ease: 'easeOut' }}
          />
        </div>
        <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
          {Math.floor(xpProgress.percentage)}% to Level {currentLevel + 1}
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 gap-3">
        {/* Total XP */}
        <div className="bg-white dark:bg-slate-800 rounded-lg p-3 shadow">
          <div className="flex items-center gap-2 mb-1">
            <Zap className="w-4 h-4 text-yellow-500" />
            <span className="text-xs text-gray-600 dark:text-gray-400">Total XP</span>
          </div>
          <div className="text-xl font-bold text-gray-800 dark:text-gray-200">
            {totalXP.toLocaleString()}
          </div>
        </div>

        {/* Daily Streak */}
        <div className="bg-white dark:bg-slate-800 rounded-lg p-3 shadow">
          <div className="flex items-center gap-2 mb-1">
            <Flame className="w-4 h-4 text-orange-500" />
            <span className="text-xs text-gray-600 dark:text-gray-400">Streak</span>
          </div>
          <div className="text-xl font-bold text-gray-800 dark:text-gray-200">
            {dailyStreak} 🔥
          </div>
        </div>
      </div>

      {/* Recent Achievements */}
      {achievements.length > 0 && (
        <div className="bg-white dark:bg-slate-800 rounded-lg p-4 shadow">
          <div className="flex items-center gap-2 mb-3">
            <Award className="w-5 h-5 text-yellow-500" />
            <span className="font-semibold text-gray-800 dark:text-gray-200">Recent Achievements</span>
          </div>
          <div className="space-y-2">
            {achievements.slice(0, 3).map((achievement) => (
              <motion.div
                key={achievement.id}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                className="flex items-center gap-2 p-2 bg-gray-50 dark:bg-slate-700 rounded"
              >
                <Trophy className={`
                  w-4 h-4
                  ${achievement.tier === 'platinum' ? 'text-gray-300' :
                    achievement.tier === 'gold' ? 'text-yellow-500' :
                    achievement.tier === 'silver' ? 'text-gray-400' :
                    'text-orange-600'
                  }
                `} />
                <div className="flex-1">
                  <div className="text-sm font-medium text-gray-800 dark:text-gray-200">
                    {achievement.name}
                  </div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">
                    {new Date(achievement.unlocked_at).toLocaleDateString()}
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      )}

      {/* Level Up Button */}
      {xpProgress.percentage >= 100 && (
        <motion.button
          initial={{ scale: 0.9 }}
          animate={{ scale: 1 }}
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          onClick={onLevelUp}
          className="w-full bg-gradient-to-r from-green-500 to-emerald-600 text-white font-bold py-3 rounded-lg shadow-lg hover:shadow-xl transition-all"
        >
          <TrendingUp className="w-5 h-5 inline mr-2" />
          Level Up Available!
        </motion.button>
      )}
    </div>
  );
}

