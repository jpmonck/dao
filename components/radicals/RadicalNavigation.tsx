'use client';

import { useState, useEffect } from 'react';
import { m, AnimatePresence } from 'framer-motion';
import { Search, Grid, List } from 'lucide-react';
import { RadicalCard } from '../learning/RadicalCard';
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
  /** Correct / practised. A measurement, not a verdict. */
  accuracy: number;
  /** True only when `isMastered` says so: spaced success, not one click. */
  mastered: boolean;
}

export function RadicalNavigation() {
  // The corpus is static and identical on the server and the client, so it can
  // be the first render. Only mastery is local, and that is read in the effect
  // below: reading storage during the first render would desynchronise
  // hydration.
  const [radicals] = useState<RadicalEntry[]>(() => radicalsInPracticeOrder());
  const [userProgress, setUserProgress] = useState<Record<string, UserProgress>>({});
  const [filter, setFilter] = useState('all');
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [userLevel, setUserLevel] = useState(1);

  useEffect(() => {
    // This browser's record exists for every learner, signed in or not. There
    // is no account read: radicals are content, and progress is local.
    const onLocalChange = () => {
      const local = readLocalRadicals();
      const map: Record<string, UserProgress> = {};
      for (const [id, progress] of Object.entries(local.radicals)) {
        map[id] = {
          radical_id: id,
          accuracy: progress.accuracy,
          mastered: isMastered(progress),
        };
      }
      setUserProgress(map);
      setUserLevel(levelForXp(local.xp));
    };
    onLocalChange();
    window.addEventListener(RADICALS_CHANGED_EVENT, onLocalChange);
    return () => window.removeEventListener(RADICALS_CHANGED_EVENT, onLocalChange);
  }, []);

  const filteredRadicals = radicals.filter(radical => {
    // Search filter
    if (searchQuery && !radical.radical.includes(searchQuery) && !radical.meaning.toLowerCase().includes(searchQuery.toLowerCase())) {
      return false;
    }

    // Status filter
    const progress = userProgress[radical.id];
    const unlocked = userLevel >= radical.unlocked_at_level;
    const mastered = progress?.mastered === true;

    if (filter === 'learned' && !mastered) return false;
    if (filter === 'learning' && (!progress || progress.accuracy === 0 || mastered)) return false;
    if (filter === 'locked' && unlocked) return false;

    return true;
  });

  return (
    <div className="bg-surface rounded-panel border border-border shadow-panel p-4 h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl font-bold text-text">Radicals</h2>
        <div className="flex space-x-2">
          <button
            onClick={() => setView(view === 'grid' ? 'list' : 'grid')}
            className="p-2 hover:bg-surface rounded-chip transition-colors"
            title={view === 'grid' ? 'List view' : 'Grid view'}
          >
            {view === 'grid' ? <List size={16} /> : <Grid size={16} />}
          </button>
        </div>
      </div>

      {/* Search and Filter */}
      <div className="space-y-3 mb-6">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-text-muted w-4 h-4" />
          <input
            type="text"
            placeholder="Search radicals…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-border rounded-chip focus:ring-2 focus:ring-focus-ring focus:border-transparent bg-surface text-text"
          />
        </div>

        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          aria-label="Filter radicals"
          className="w-full px-3 py-2 border border-border rounded-chip focus:ring-2 focus:ring-focus-ring focus:border-transparent bg-surface text-text"
        >
          <option value="all">All radicals</option>
          <option value="learned">Mastered</option>
          <option value="learning">Learning</option>
          <option value="locked">Locked</option>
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

            return (
              <m.div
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
                    accuracy: progress?.accuracy ?? 0,
                    mastered: progress?.mastered === true,
                    unlocked: unlocked,
                    difficulty_level: radical.difficulty_level,
                    unlocked_at_level: radical.unlocked_at_level,
                  }}
                  onSelect={() => {
                    // Pass the whole corpus entry: the detail view and every
                    // practice mode read the seed's own field names.
                    const event = new CustomEvent('radical-selected', {
                      detail: radical,
                      bubbles: true,
                      cancelable: true,
                    });
                    window.dispatchEvent(event);
                  }}
                  userLevel={userLevel}
                />
              </m.div>
            );
          })}
        </AnimatePresence>
      </div>

      {/* Stats Footer */}
      <div className="mt-4 pt-4 border-t border-border text-sm text-text-muted">
        <div className="flex justify-between">
          <span>Total: {radicals.length}</span>
          {/*
            Only an earned verdict counts. Before this, the number was
            "radicals whose accuracy is over 90%", which one correct answer
            satisfied; now it is `isMastered`, which needs spaced success.
          */}
          <span>Mastered: {Object.values(userProgress).filter(p => p.mastered).length}</span>
        </div>
      </div>
    </div>
  );
}

