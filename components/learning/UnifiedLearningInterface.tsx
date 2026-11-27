'use client';

import { useState, useEffect } from 'react';
import { RadicalCard } from './RadicalCard';
import { GameProgress } from './GameProgress';
import { RadicalDetailView } from '@/components/radicals/RadicalDetailView';
import { createClient } from '@/lib/supabase/client';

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
    return () => {
      window.removeEventListener('radical-selected', handleRadicalSelect as EventListener);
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

      // Load user progress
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

        if (progressData) {
          const progressMap: Record<string, UserProgress> = {};
          progressData.forEach(p => {
            progressMap[p.radical_id] = {
              radical_id: p.radical_id,
              mastery_level: p.mastery_level,
              unlocked: p.mastery_level > 0,
            };
          });
          setUserProgress(progressMap);
        }

        if (gameError) {
          console.error('Error loading game progress:', gameError);
        }

        if (gameData) {
          setGameState({
            currentLevel: gameData.current_level || 1,
            totalXP: gameData.total_xp || 0,
            dailyStreak: gameData.daily_streak || 0,
            xpProgress: {
              current: (gameData.total_xp || 0) % 100,
              required: 100,
              percentage: ((gameData.total_xp || 0) % 100) / 100 * 100,
            },
          });
        } else {
          // Initialize default game state if no data exists
          setGameState({
            currentLevel: 1,
            totalXP: 0,
            dailyStreak: 0,
            xpProgress: {
              current: 0,
              required: 100,
              percentage: 0,
            },
          });
        }
      }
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
          <h2 className="text-xl font-bold mb-4 text-gray-800 dark:text-gray-200">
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
          <div className="bg-white dark:bg-slate-800 rounded-xl p-12 shadow-lg text-center">
            <div className="text-6xl mb-4">🎯</div>
            <h2 className="text-2xl font-bold mb-2 text-gray-800 dark:text-gray-200">
              Select a Radical
            </h2>
            <p className="text-gray-600 dark:text-gray-400">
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

