import { UnifiedLearningInterface } from '@/components/learning/UnifiedLearningInterface';
import { RadicalNavigation } from '@/components/radicals/RadicalNavigation';
import { PracticeArena } from '@/components/practice/PracticeArena';
import { LocalGameProgress } from '@/components/learning/LocalGameProgress';
import { AchievementToast } from '@/components/game/AchievementToast';
import { displaySerif } from "@/lib/fonts/display";
import { MotionProvider } from "@/components/motion/motion-provider";

export default function LearnPage() {
  return (
    <MotionProvider>
      <div className={`min-h-surface bg-background ${displaySerif.variable}`}>
        {/* Achievement Notifications */}
        <AchievementToast />

        <div className="container mx-auto p-4">
          <div className="mb-6">
            <h1 className="font-display text-display text-text mb-2">
              Radical Learning
            </h1>
            <p className="text-text-muted">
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
              <LocalGameProgress />
            </div>
          </div>
        </div>
      </div>
    </MotionProvider>
  );
}

