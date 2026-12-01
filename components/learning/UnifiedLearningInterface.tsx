'use client';

import { useState, useEffect } from 'react';
import { RadicalCard } from './RadicalCard';
import { GameProgress } from './GameProgress';
import { RadicalDetailView } from '@/components/radicals/RadicalDetailView';
import {
  isMastered,
  levelForXp,
  readLocalRadicals,
  RADICALS_CHANGED_EVENT,
} from '@/lib/practice/local-progress';
import { radicalsInPracticeOrder } from '@/lib/practice/radicals';
import type { RadicalEntry } from '@/content/schema';

interface UserProgress {
  radical_id: string;
  /** Correct / practised. */
  accuracy: number;
  /** Earned mastery, from `isMastered`. */
  mastered: boolean;
  unlocked: boolean;
}

export function UnifiedLearningInterface() {
  // Static corpus first (identical on the server and the client); the browser
  // record is read after mount so hydration stays deterministic.
  const [radicals] = useState<RadicalEntry[]>(() => radicalsInPracticeOrder());
  const [userProgress, setUserProgress] = useState<Record<string, UserProgress>>({});
  const [gameState, setGameState] = useState({
    currentLevel: 1,
    totalXP: 0,
    dailyStreak: 0,
    xpProgress: { current: 0, required: 100, percentage: 0 },
  });
  // Start on the first radical rather than an instruction. The corpus is the
  // same array on the server and the client, so this is deterministic and the
  // detail column shows real content instead of leaving two thirds of the page
  // blank until the learner picks something.
  const [selectedRadical, setSelectedRadical] = useState<RadicalEntry | null>(
    () => radicals[0] ?? null,
  );
  const [selectedPracticeMode, setSelectedPracticeMode] = useState<string | null>(null);

  useEffect(() => {
    // Listen for radical selection from navigation
    const handleRadicalSelect = (event: CustomEvent) => {
      setSelectedRadical(event.detail);
      setSelectedPracticeMode(null);
    };

    window.addEventListener('radical-selected', handleRadicalSelect as EventListener);

    // Local-first: an answer is written to this browser before any account
    // call, so the sidebar follows it even signed out.
    const onLocalChange = () => {
      const local = readLocalRadicals();
      const progressMap: Record<string, UserProgress> = {};
      for (const [id, progress] of Object.entries(local.radicals)) {
        progressMap[id] = {
          radical_id: id,
          accuracy: progress.accuracy,
          mastered: isMastered(progress),
          unlocked: progress.accuracy > 0,
        };
      }
      setUserProgress(progressMap);
      const level = levelForXp(local.xp);
      setGameState({
        currentLevel: level,
        totalXP: local.xp,
        dailyStreak: 0,
        xpProgress: {
          current: local.xp % 100,
          required: 100,
          percentage: ((local.xp % 100) / 100) * 100,
        },
      });
    };
    onLocalChange();
    window.addEventListener(RADICALS_CHANGED_EVENT, onLocalChange);

    return () => {
      window.removeEventListener('radical-selected', handleRadicalSelect as EventListener);
      window.removeEventListener(RADICALS_CHANGED_EVENT, onLocalChange);
    };
  }, []);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 p-6 max-w-7xl mx-auto">
      {/* Radical Navigation Sidebar */}
      <div className="lg:col-span-1">
        <div className="sticky top-6">
          <h2 className="text-xl font-bold mb-4 text-text">
            Radicals
          </h2>
          <div className="space-y-3 max-h-[calc(100vh-200px)] overflow-y-auto">
            {radicals.map((radical) => {
              const progress = userProgress[radical.id];
              const unlocked = !progress || gameState.currentLevel >= radical.unlocked_at_level;
              
              return (
                <RadicalCard
                  key={radical.id}
                  radical={{
                    id: radical.id,
                    character: radical.radical,
                    meaning: radical.meaning,
                    story: radical.story_mnemonic,
                    accuracy: progress?.accuracy ?? 0,
                    mastered: progress?.mastered === true,
                    unlocked: unlocked,
                    difficulty_level: radical.difficulty_level,
                    unlocked_at_level: radical.unlocked_at_level,
                  }}
                  onSelect={setSelectedRadical}
                  userLevel={gameState.currentLevel}
                />
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Learning Area */}
      <div className="lg:col-span-2">
        {selectedRadical ? (
          <RadicalDetailView
            radical={selectedRadical}
            onStartPractice={(mode) => {
              setSelectedPracticeMode(mode);
              // Scroll to practice arena
              document.getElementById('practice-arena')?.scrollIntoView({ behavior: 'smooth' });
            }}
            userLevel={gameState.currentLevel}
          />
        ) : (
          <div className="bg-surface rounded-panel border border-border p-12 shadow-panel text-center">
            <h2 className="text-2xl font-bold mb-2 text-text">
              Select a Radical
            </h2>
            <p className="text-text-muted">
              Choose a radical from the sidebar to start learning
            </p>
          </div>
        )}
      </div>

      {/* Game Progress Sidebar */}
      <div className="lg:col-span-1">
        <div className="sticky top-6">
          <GameProgress progress={gameState} />
        </div>
      </div>
    </div>
  );
}

