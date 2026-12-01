'use client';

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Trophy, X } from 'lucide-react';
import { Achievement } from './AchievementSystem';

export function AchievementToast() {
  const [achievements, setAchievements] = useState<Achievement[]>([]);

  useEffect(() => {
    // Listen for achievement unlocks via Supabase realtime or custom events
    // For now, this is a placeholder that can be triggered manually
    const handleAchievementUnlock = (event: CustomEvent<Achievement>) => {
      setAchievements(prev => [...prev, event.detail]);
      
      // Auto-remove after 5 seconds
      setTimeout(() => {
        setAchievements(prev => prev.filter(a => a.id !== event.detail.id));
      }, 5000);
    };

    window.addEventListener('achievement-unlocked', handleAchievementUnlock as EventListener);
    
    return () => {
      window.removeEventListener('achievement-unlocked', handleAchievementUnlock as EventListener);
    };
  }, []);

  return (
    <div className="fixed top-4 right-4 z-50 space-y-2">
      <AnimatePresence>
        {achievements.map((achievement) => (
          <motion.div
            key={achievement.id}
            initial={{ opacity: 0, x: 300, scale: 0.8 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 300, scale: 0.8 }}
            className="bg-gradient-to-r from-warning/40 to-warning rounded-panel shadow-panel p-4 min-w-[320px] max-w-md"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center" aria-hidden="true">
                <achievement.icon className="h-6 w-6 text-on-warning" />
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <Trophy className="w-5 h-5 text-on-warning" aria-hidden="true" />
                  <h3 className="font-bold text-on-warning text-lg">Achievement unlocked</h3>
                </div>
                <p className="text-on-warning font-semibold mb-1">{achievement.name}</p>
                <p className="text-on-warning/90 text-sm">{achievement.description}</p>
                <div className="mt-2 flex items-center gap-2">
                  <span className="text-on-warning/80 text-xs">+{achievement.xpReward} XP</span>
                </div>
              </div>
              <button
                onClick={() => setAchievements(prev => prev.filter(a => a.id !== achievement.id))}
                className="text-on-warning/80 hover:text-on-warning transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

// Helper function to trigger achievement unlock
export function triggerAchievementUnlock(achievement: Achievement) {
  const event = new CustomEvent('achievement-unlocked', { detail: achievement });
  window.dispatchEvent(event);
}
