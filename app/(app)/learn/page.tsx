import type { Metadata } from "next";
import { UnifiedLearningInterface } from '@/components/learning/UnifiedLearningInterface';
import { PracticeArena } from '@/components/practice/PracticeArena';
import { AchievementToast } from '@/components/game/AchievementToast';
import { displaySerif } from "@/lib/fonts/display";
import { MotionProvider } from "@/components/motion/motion-provider";

export const metadata: Metadata = {
  title: "Radicals",
};

/**
 * Radicals: the list, the entry, and the practice arena.
 *
 * The page used to lay out its own three columns and put `RadicalNavigation` and
 * `LocalGameProgress` in the outer two, while `UnifiedLearningInterface` rendered
 * a second radical list and a second progress panel in the middle. Both lists
 * were the full corpus, so `/learn` shipped the same 50 radicals and the same
 * four practice buttons twice — the bulk of its ~1,990 DOM nodes, and a duplicate
 * set of controls for anyone navigating by keyboard.
 *
 * The surface now has one owner. `UnifiedLearningInterface` renders the columns;
 * the page supplies the heading and the arena below them.
 */
export default function LearnPage() {
  return (
    <MotionProvider>
      <div className={`min-h-surface bg-background ${displaySerif.variable}`}>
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

          <UnifiedLearningInterface />

          <div className="mt-6">
            <PracticeArena />
          </div>
        </div>
      </div>
    </MotionProvider>
  );
}
