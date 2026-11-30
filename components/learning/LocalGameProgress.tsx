'use client';

import { useEffect, useState } from 'react';

import { GameProgress } from '@/components/learning/GameProgress';
import {
  levelForXp,
  readLocalRadicals,
  RADICALS_CHANGED_EVENT,
  type LocalRadicalState,
} from '@/lib/practice/local-progress';

function gameStateOf(local: LocalRadicalState) {
  const level = levelForXp(local.xp);
  const current = local.xp % 100;
  return {
    currentLevel: level,
    totalXP: local.xp,
    dailyStreak: 0,
    xpProgress: { current, required: 100, percentage: current },
  };
}

/**
 * The XP panel for `/learn`, read from this browser.
 *
 * The page used to pass a literal `{ totalXP: 0, dailyStreak: 0 }`, so a
 * learner could practise for an hour and watch the sidebar stay at zero. The
 * local record now drives it, and a practice answer announces itself so the
 * numbers move without a reload.
 *
 * Rendering starts from the empty state and reads storage in an effect: the
 * server cannot know what is in the browser, and reading it during the first
 * render would desynchronise hydration.
 */
export function LocalGameProgress() {
  const [state, setState] = useState(() => gameStateOf({ radicals: {}, xp: 0 }));

  useEffect(() => {
    const read = () => setState(gameStateOf(readLocalRadicals()));
    read();
    window.addEventListener(RADICALS_CHANGED_EVENT, read);
    return () => window.removeEventListener(RADICALS_CHANGED_EVENT, read);
  }, []);

  return <GameProgress progress={state} />;
}
