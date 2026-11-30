'use client';

import { useState, useEffect } from 'react';
import { RadicalCard } from './RadicalCard';
import { GameProgress } from './GameProgress';
import { RadicalDetailView } from '@/components/radicals/RadicalDetailView';
import { createClient } from '@/lib/supabase/client';
import {
  levelForXp,
  readLocalRadicals,
  RADICALS_CHANGED_EVENT,
} from '@/lib/practice/local-progress';

interface Radical {
  id: string;
  radical: string;
  meaning: string;
  pinyin?: string;
  story_mnemonic?: string;
  difficulty_level: number;
  unlocked_at_level: number;
}

interface UserProgress {
  radical_id: string;
  mastery_level: number;
  unlocked: boolean;
}

export function UnifiedLearningInterface() {
  const [radicals, setRadicals] = useState<Radical[]>([]);
  const [userProgress, setUserProgress] = useState<Record<string, UserProgress>>({});
  const [gameState, setGameState] = useState({
    currentLevel: 1,
    totalXP: 0,
    dailyStreak: 0,
    xpProgress: { current: 0, required: 100, percentage: 0 },
  });
  const [selectedRadical, setSelectedRadical] = useState<Radical | null>(null);
  const [selectedPracticeMode, setSelectedPracticeMode] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadData();

    // Listen for radical selection from navigation
    const handleRadicalSelect = (event: CustomEvent) => {
      console.log('UnifiedLearningInterface: Radical selected', event.detail);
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
          mastery_level: progress.mastery,
          unlocked: progress.mastery > 0,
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
    window.addEventListener(RADICALS_CHANGED_EVENT, onLocalChange);

    return () => {
      window.removeEventListener('radical-selected', handleRadicalSelect as EventListener);
      window.removeEventListener(RADICALS_CHANGED_EVENT, onLocalChange);
    };
  }, []);

  async function loadData() {
    const supabase = createClient();
    
    try {
      // Load radicals
      const { data: radicalsData } = await supabase
        .from('learning_radicals')
        .select('*')
        .order('unlocked_at_level', { ascending: true })
        .order('difficulty_level', { ascending: true });

      if (radicalsData) {
        setRadicals(radicalsData);
      }

      // Load this browser's progress first: it exists for every learner.
      const local = readLocalRadicals();
      const progressMap: Record<string, UserProgress> = {};
      for (const [id, progress] of Object.entries(local.radicals)) {
        progressMap[id] = {
          radical_id: id,
          mastery_level: progress.mastery,
          unlocked: progress.mastery > 0,
        };
      }
      let level = levelForXp(local.xp);
      let totalXP = local.xp;
      let streak = 0;

      // The account copy is merged over it when available.
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: progressData, error: progressError } = await supabase
          .from('user_radical_progress')
          .select('*')
          .eq('user_id', user.id);

        if (progressError) {
          console.error('Error loading radical progress:', progressError);
        }

        const { data: gameData, error: gameError } = await supabase
          .from('user_game_progress')
          .select('*')
          .eq('user_id', user.id)
          .maybeSingle(); // Use maybeSingle() instead of single() to handle missing rows gracefully

        progressData?.forEach(p => {
          progressMap[p.radical_id] = {
            radical_id: p.radical_id,
            mastery_level: p.mastery_level,
            unlocked: p.mastery_level > 0,
          };
        });

        if (gameError) {
          console.error('Error loading game progress:', gameError);
        }

        if (gameData) {
          level = Math.max(level, gameData.current_level || 1);
          totalXP = Math.max(totalXP, gameData.total_xp || 0);
          streak = gameData.daily_streak || 0;
        }
      }

      setUserProgress(progressMap);
      setGameState({
        currentLevel: level,
        totalXP,
        dailyStreak: streak,
        xpProgress: {
          current: totalXP % 100,
          required: 100,
          percentage: ((totalXP % 100) / 100) * 100,
        },
      });
    } catch (error) {
      console.error('Error loading data:', error);
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="text-lg">Loading...</div>
      </div>
    );
  }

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
                    mastery: progress?.mastery_level || 0,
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
            <div className="text-6xl mb-4">🎯</div>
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

