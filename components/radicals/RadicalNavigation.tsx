'use client';

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, Grid, List } from 'lucide-react';
import { RadicalCard } from '../learning/RadicalCard';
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
}

export function RadicalNavigation() {
  const [radicals, setRadicals] = useState<Radical[]>([]);
  const [userProgress, setUserProgress] = useState<Record<string, UserProgress>>({});
  const [filter, setFilter] = useState('all');
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [userLevel, setUserLevel] = useState(1);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    const supabase = createClient();

    try {
      // Load radicals
      const { data: radicalsData, error: radicalsError } = await supabase
        .from('learning_radicals')
        .select('*')
        .order('unlocked_at_level', { ascending: true })
        .order('difficulty_level', { ascending: true });

      console.log('RadicalNavigation: Loaded radicals:', radicalsData?.length || 0);
      if (radicalsError) {
        console.error('RadicalNavigation: Error loading radicals:', radicalsError);
      }
      if (radicalsData && radicalsData.length > 0) {
        console.log('RadicalNavigation: First radical sample:', radicalsData[0]);
        console.log('RadicalNavigation: First radical pinyin:', radicalsData[0]?.pinyin);
        console.log('RadicalNavigation: All radical fields:', Object.keys(radicalsData[0] || {}));
      } else {
        console.warn('RadicalNavigation: No radicals found in database!');
      }

      if (radicalsData) {
        setRadicals(radicalsData);
      }

      // Load user progress and level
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
          .select('current_level')
          .eq('user_id', user.id)
          .maybeSingle(); // Use maybeSingle() to handle missing rows gracefully

        if (gameError) {
          console.error('Error loading game progress:', gameError);
        }

        if (progressData) {
          const progressMap: Record<string, UserProgress> = {};
          progressData.forEach(p => {
            progressMap[p.radical_id] = {
              radical_id: p.radical_id,
              mastery_level: p.mastery_level,
            };
          });
          setUserProgress(progressMap);
        }

        if (gameData) {
          setUserLevel(gameData.current_level || 1);
        } else {
          // Default to level 1 if no game progress exists
          setUserLevel(1);
        }
      }
    } catch (error) {
      console.error('Error loading radicals:', error);
    } finally {
      setLoading(false);
    }
  }

  const filteredRadicals = radicals.filter(radical => {
    // Search filter
    if (searchQuery && !radical.radical.includes(searchQuery) && !radical.meaning.toLowerCase().includes(searchQuery.toLowerCase())) {
      return false;
    }

    // Status filter
    const progress = userProgress[radical.id];
    const unlocked = userLevel >= radical.unlocked_at_level;
    const mastered = progress && progress.mastery_level >= 90;

    if (filter === 'learned' && !mastered) return false;
    if (filter === 'learning' && (!progress || progress.mastery_level === 0 || mastered)) return false;
    if (filter === 'locked' && unlocked) return false;

    return true;
  });

  if (loading) {
    return (
      <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg p-4 h-full flex items-center justify-center">
        <div className="text-gray-500">Loading radicals...</div>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-lg p-4 h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl font-bold text-gray-800 dark:text-gray-200">部首导航</h2>
        <div className="flex space-x-2">
          <button
            onClick={() => setView(view === 'grid' ? 'list' : 'grid')}
            className="p-2 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg transition-colors"
            title={view === 'grid' ? 'List view' : 'Grid view'}
          >
            {view === 'grid' ? <List size={16} /> : <Grid size={16} />}
          </button>
        </div>
      </div>

      {/* Search and Filter */}
      <div className="space-y-3 mb-6">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
          <input
            type="text"
            placeholder="搜索部首..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white dark:bg-slate-900 text-gray-900 dark:text-gray-100"
          />
        </div>

        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="w-full px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white dark:bg-slate-900 text-gray-900 dark:text-gray-100"
        >
          <option value="all">全部部首</option>
          <option value="learned">已掌握</option>
          <option value="learning">学习中</option>
          <option value="locked">未解锁</option>
        </select>
      </div>

      {/* Radicals Grid */}
      <div className={`
        flex-1 overflow-y-auto
        ${view === 'grid'
          ? 'grid grid-cols-2 gap-3'
          : 'space-y-2'
        }
      `}>
        <AnimatePresence>
          {filteredRadicals.map((radical, index) => {
            const progress = userProgress[radical.id];
            const unlocked = userLevel >= radical.unlocked_at_level;
            
            // Debug: Log first radical to check if data is loading
            if (index === 0) {
              console.log('RadicalNavigation: First radical loaded:', {
                id: radical.id,
                radical: radical.radical,
                meaning: radical.meaning,
                unlocked_at_level: radical.unlocked_at_level,
                userLevel,
                unlocked
              });
            }

            return (
              <motion.div
                key={radical.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.05 }}
              >
                <RadicalCard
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
                  onSelect={(rad) => {
                    // Trigger selection in parent - pass the full database radical object
                    console.log('RadicalCard clicked, dispatching event:', radical);
                    const event = new CustomEvent('radical-selected', { 
                      detail: radical, // Pass the full radical object from database
                      bubbles: true,
                      cancelable: true
                    });
                    window.dispatchEvent(event);
                    console.log('Event dispatched, detail:', event.detail);
                  }}
                  userLevel={userLevel}
                />
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {/* Stats Footer */}
      <div className="mt-4 pt-4 border-t border-gray-200 dark:border-gray-700 text-sm text-gray-600 dark:text-gray-400">
        <div className="flex justify-between">
          <span>总计: {radicals.length}</span>
          <span>已掌握: {Object.values(userProgress).filter(p => p.mastery_level >= 90).length}</span>
        </div>
      </div>
    </div>
  );
}

