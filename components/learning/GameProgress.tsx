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
        className="bg-brand rounded-panel p-6 text-brand-contrast text-center shadow-panel"
      >
        <div className="text-4xl font-bold mb-1">Level {currentLevel}</div>
        <div className="text-sm opacity-90">Radical Master</div>
      </motion.div>

      {/* XP Progress */}
      <div className="bg-surface rounded-chip border border-border p-4 shadow-panel">
        <div className="flex justify-between items-center mb-2">
          <span className="text-sm font-medium text-text">XP Progress</span>
          <span className="text-sm font-bold text-brand">
            {xpProgress.current} / {xpProgress.required}
          </span>
        </div>
        <div className="w-full bg-border rounded-full h-3 overflow-hidden">
          <motion.div
            className="bg-brand h-3 rounded-full"
            initial={{ width: 0 }}
            animate={{ width: `${xpProgress.percentage}%` }}
            transition={{ duration: 1, ease: 'easeOut' }}
          />
        </div>
        <div className="text-xs text-text-muted mt-1">
          {Math.floor(xpProgress.percentage)}% to Level {currentLevel + 1}
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 gap-3">
        {/* Total XP */}
        <div className="bg-surface rounded-chip border border-border p-3 shadow-panel">
          <div className="flex items-center gap-2 mb-1">
            <Zap className="w-4 h-4 text-warning" />
            <span className="text-xs text-text-muted">Total XP</span>
          </div>
          <div className="text-xl font-bold text-text">
            {totalXP.toLocaleString("en-US")}
          </div>
        </div>

        {/* Daily Streak */}
        <div className="bg-surface rounded-chip border border-border p-3 shadow-panel">
          <div className="flex items-center gap-2 mb-1">
            <Flame className="w-4 h-4 text-warning" />
            <span className="text-xs text-text-muted">Streak</span>
          </div>
          <div className="text-xl font-bold text-text">
            {dailyStreak} 🔥
          </div>
        </div>
      </div>

      {/* Recent Achievements */}
      {achievements.length > 0 && (
        <div className="bg-surface rounded-chip border border-border p-4 shadow-panel">
          <div className="flex items-center gap-2 mb-3">
            <Award className="w-5 h-5 text-warning" />
            <span className="font-semibold text-text">Recent Achievements</span>
          </div>
          <div className="space-y-2">
            {achievements.slice(0, 3).map((achievement) => (
              <motion.div
                key={achievement.id}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                className="flex items-center gap-2 p-2 bg-background rounded-chip"
              >
                <Trophy className={`
                  w-4 h-4
                  ${achievement.tier === 'platinum' ? 'text-text-muted' :
                    achievement.tier === 'gold' ? 'text-warning' :
                    achievement.tier === 'silver' ? 'text-text-muted' :
                    'text-warning'
                  }
                `} />
                <div className="flex-1">
                  <div className="text-sm font-medium text-text">
                    {achievement.name}
                  </div>
                  <div className="text-xs text-text-muted">
                    {new Date(achievement.unlocked_at).toLocaleDateString("en-US")}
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
          className="w-full bg-success text-on-success font-bold py-3 rounded-chip shadow-panel hover:bg-success/90 transition-colors"
        >
          <TrendingUp className="w-5 h-5 inline mr-2" />
          Level Up Available!
        </motion.button>
      )}
    </div>
  );
}

