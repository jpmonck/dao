'use client';

import { motion } from 'framer-motion';
import { Lock, Unlock, Star, TrendingUp } from 'lucide-react';

interface RadicalCardProps {
  radical: {
    id: string;
    character: string;
    meaning: string;
    story?: string;
    mastery?: number;
    unlocked: boolean;
    difficulty_level: number;
    unlocked_at_level: number;
  };
  onSelect: (radical: any) => void;
  userLevel?: number;
}

export function RadicalCard({ radical, onSelect, userLevel = 1 }: RadicalCardProps) {
  const isUnlocked = radical.unlocked && userLevel >= radical.unlocked_at_level;
  const mastery = radical.mastery || 0;

  const handleClick = () => {
    console.log('RadicalCard clicked:', { radical, isUnlocked, userLevel });
    if (isUnlocked && onSelect) {
      console.log('Calling onSelect with:', radical);
      onSelect(radical);
    } else {
      console.log('Card is locked or onSelect not available');
    }
  };

  return (
    <motion.div
      whileHover={isUnlocked ? { y: -4, scale: 1.02 } : {}}
      className={`
        relative p-4 rounded-xl border-2 cursor-pointer transition-all duration-200
        ${isUnlocked
          ? 'bg-white dark:bg-slate-800 border-blue-200 dark:border-blue-800 shadow-lg hover:shadow-xl'
          : 'bg-gray-100 dark:bg-slate-900 border-gray-300 dark:border-gray-700 opacity-60 cursor-not-allowed'
        }
      `}
      onClick={handleClick}
    >
      {/* Mastery Indicator */}
      {isUnlocked && mastery > 0 && (
        <div className="absolute -top-2 -right-2 z-10">
          <div className="relative">
            <div className={`
              w-10 h-10 rounded-full flex items-center justify-center text-white text-xs font-bold
              ${mastery >= 90 ? 'bg-gradient-to-r from-green-500 to-emerald-600' :
                mastery >= 70 ? 'bg-gradient-to-r from-blue-500 to-purple-600' :
                mastery >= 50 ? 'bg-gradient-to-r from-yellow-500 to-orange-500' :
                'bg-gradient-to-r from-gray-400 to-gray-500'
              }
            `}>
              {mastery}%
            </div>
            {mastery >= 90 && (
              <Star className="absolute -top-1 -right-1 w-4 h-4 text-yellow-400 fill-yellow-400" />
            )}
          </div>
        </div>
      )}

      {/* Lock/Unlock Icon */}
      <div className="absolute top-2 left-2">
        {isUnlocked ? (
          <Unlock className="w-4 h-4 text-green-500" />
        ) : (
          <Lock className="w-4 h-4 text-gray-400" />
        )}
      </div>

      {/* Level Requirement Badge */}
      {!isUnlocked && (
        <div className="absolute top-2 right-2 bg-gray-200 dark:bg-gray-700 px-2 py-1 rounded text-xs font-semibold">
          Lv {radical.unlocked_at_level}
        </div>
      )}

      {/* Radical Character */}
      <div className="text-center mb-3 mt-6">
        <div className="text-5xl font-serif text-gray-800 dark:text-gray-200 mb-2">
          {radical.character}
        </div>
        <div className="text-sm text-gray-600 dark:text-gray-400 font-medium">
          {radical.meaning}
        </div>
      </div>

      {/* Progress Bar */}
      {isUnlocked && mastery > 0 && (
        <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2 mb-2">
          <motion.div
            className={`
              h-2 rounded-full
              ${mastery >= 90 ? 'bg-gradient-to-r from-green-400 to-emerald-500' :
                mastery >= 70 ? 'bg-gradient-to-r from-blue-400 to-purple-500' :
                mastery >= 50 ? 'bg-gradient-to-r from-yellow-400 to-orange-500' :
                'bg-gradient-to-r from-gray-400 to-gray-500'
              }
            `}
            initial={{ width: 0 }}
            animate={{ width: `${mastery}%` }}
            transition={{ duration: 1, ease: 'easeOut' }}
          />
        </div>
      )}

      {/* Difficulty Indicator */}
      <div className="flex justify-center gap-1 mb-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={i}
            className={`
              w-1.5 h-1.5 rounded-full
              ${i < radical.difficulty_level
                ? 'bg-yellow-500'
                : 'bg-gray-200 dark:bg-gray-700'
              }
            `}
          />
        ))}
      </div>

      {/* Quick Actions */}
      {isUnlocked && (
        <div className="flex justify-between items-center text-xs text-gray-500 dark:text-gray-400 mt-2 pt-2 border-t border-gray-200 dark:border-gray-700">
          <button
            className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors font-medium"
            onClick={(e) => {
              e.stopPropagation();
              onSelect(radical);
            }}
          >
            Practice
          </button>
          {radical.story && (
            <button className="hover:text-green-600 dark:hover:text-green-400 transition-colors font-medium">
              Story
            </button>
          )}
          <button className="hover:text-purple-600 dark:hover:text-purple-400 transition-colors font-medium">
            Characters
          </button>
        </div>
      )}

      {/* Unlock Message */}
      {!isUnlocked && (
        <div className="text-center text-xs text-gray-400 dark:text-gray-500 mt-2">
          Unlock at Level {radical.unlocked_at_level}
        </div>
      )}
    </motion.div>
  );
}

