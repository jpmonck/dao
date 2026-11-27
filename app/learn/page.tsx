import { UnifiedLearningInterface } from '@/components/learning/UnifiedLearningInterface';
import { RadicalNavigation } from '@/components/radicals/RadicalNavigation';
import { PracticeArena } from '@/components/practice/PracticeArena';
import { GameProgress } from '@/components/learning/GameProgress';
import { AchievementToast } from '@/components/game/AchievementToast';
import { MainNav } from '@/components/layout/main-nav';

export default function LearnPage() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-purple-100 dark:from-slate-900 dark:to-slate-800">
      <MainNav />
      {/* Achievement Notifications */}
      <AchievementToast />

      <div className="container mx-auto p-4">
        <div className="mb-6">
          <h1 className="text-4xl font-bold text-gray-900 dark:text-gray-100 mb-2">
            Radical Learning
          </h1>
          <p className="text-gray-600 dark:text-gray-400">
            Master Chinese radicals through interactive practice and gamified progression
          </p>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Radical Navigation - Left Sidebar */}
          <div className="xl:col-span-2">
            <RadicalNavigation />
          </div>

          {/* Main Learning Area - Center */}
          <div className="xl:col-span-8">
            <div className="space-y-6">
              <UnifiedLearningInterface />
              <PracticeArena />
            </div>
          </div>

          {/* Game Progress - Right Sidebar */}
          <div className="xl:col-span-2">
            <GameProgress
              progress={{
                currentLevel: 1,
                totalXP: 0,
                dailyStreak: 0,
                xpProgress: { current: 0, required: 100, percentage: 0 },
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

