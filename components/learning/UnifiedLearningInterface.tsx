'use client';

import { useState, useEffect } from 'react';
import { RadicalDetailView } from '@/components/radicals/RadicalDetailView';
import { RadicalNavigation } from '@/components/radicals/RadicalNavigation';
import { LocalGameProgress } from './LocalGameProgress';
import { levelForXp, RADICALS_CHANGED_EVENT, readLocalRadicals } from '@/lib/practice/local-progress';
import { radicalsInPracticeOrder } from '@/lib/practice/radicals';
import type { RadicalEntry } from '@/content/schema';

/**
 * The radical surface: choose one, read it, and practise it.
 *
 * It owns the three columns so the page cannot give it a second copy of any of
 * them. It used to render its own radical list and progress panel inside a page
 * that also rendered `RadicalNavigation` and `LocalGameProgress` beside it — so
 * `/learn` painted the 50-radical list twice and the practice buttons twice,
 * which is where most of its 1,990 DOM nodes went. `RadicalNavigation` is the
 * better list (search, mastery filter, view toggle), so it is the one that
 * stayed.
 *
 * Selection still travels as a `radical-selected` window event: that is how the
 * practice arena already learns which radical to drill, and keeping one channel
 * means the detail panel and the arena cannot disagree about the selection.
 */
export function UnifiedLearningInterface() {
  // The corpus is static and identical on the server and the client, so it can
  // be the first render. Only the level is local, and it is read after mount.
  const [radicals] = useState<RadicalEntry[]>(() => radicalsInPracticeOrder());
  const [selectedRadical, setSelectedRadical] = useState<RadicalEntry | null>(
    () => radicals[0] ?? null,
  );
  const [userLevel, setUserLevel] = useState(1);

  useEffect(() => {
    const handleRadicalSelect = (event: CustomEvent) => {
      setSelectedRadical(event.detail);
    };
    window.addEventListener('radical-selected', handleRadicalSelect as EventListener);

    // Follow this browser's XP so the detail panel stops describing a variant as
    // locked the moment its level is earned. Reading storage during render would
    // desynchronise hydration, so it is read here.
    const readLevel = () => setUserLevel(levelForXp(readLocalRadicals().xp));
    readLevel();
    window.addEventListener(RADICALS_CHANGED_EVENT, readLevel);

    return () => {
      window.removeEventListener('radical-selected', handleRadicalSelect as EventListener);
      window.removeEventListener(RADICALS_CHANGED_EVENT, readLevel);
    };
  }, []);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* The list: search, filter and view toggle live here. */}
      <div className="lg:col-span-3">
        <div className="lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)]">
          <RadicalNavigation />
        </div>
      </div>

      {/* The radical that was chosen. */}
      <div className="lg:col-span-6">
        {selectedRadical ? (
          <RadicalDetailView
            radical={selectedRadical}
            onStartPractice={() => {
              // The detail view already dispatches `practice-mode-selected`,
              // which the arena listens for; this only moves the learner to it.
              document.getElementById('practice-arena')?.scrollIntoView({ behavior: 'smooth' });
            }}
            userLevel={userLevel}
          />
        ) : (
          <div className="rounded-panel border border-border bg-surface p-12 text-center shadow-panel">
            <h2 className="mb-2 text-2xl font-bold text-text">Select a Radical</h2>
            <p className="text-text-muted">Choose a radical from the list to start learning</p>
          </div>
        )}
      </div>

      {/* What practice has earned so far. */}
      <div className="lg:col-span-3">
        <div className="lg:sticky lg:top-6">
          <LocalGameProgress />
        </div>
      </div>
    </div>
  );
}
