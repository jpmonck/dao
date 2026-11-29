'use client';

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
    <div
      className={`
 relative p-4 rounded-panel border cursor-pointer transition-colors
 ${isUnlocked
 ? 'bg-surface border-brand/30 shadow-panel hover:shadow-panel'
 : 'bg-surface border-border opacity-60 cursor-not-allowed'
 }`}
      onClick={handleClick}
    >
      {/* Mastery Indicator */}
      {isUnlocked && mastery > 0 && (
        <div className="absolute -top-2 -right-2 z-10">
          <div className="relative">
            <div className={`
              w-10 h-10 rounded-full flex items-center justify-center text-brand-contrast text-xs font-bold
              ${mastery >= 90 ? 'bg-success' :
                mastery >= 70 ? 'bg-brand' :
                mastery >= 50 ? 'bg-warning' :
                'bg-gradient-to-r from-border to-text-muted'
              }
            `}>
              {mastery}%
            </div>
            {mastery >= 90 && (
              <Star className="absolute -top-1 -right-1 w-4 h-4 text-warning fill-warning" />
            )}
          </div>
        </div>
      )}

      {/* Lock/Unlock Icon */}
      <div className="absolute top-2 left-2">
        {isUnlocked ? (
          <Unlock className="w-4 h-4 text-success" />
        ) : (
          <Lock className="w-4 h-4 text-text-muted" />
        )}
      </div>

      {/* Level Requirement Badge */}
      {!isUnlocked && (
        <div className="absolute top-2 right-2 bg-border px-2 py-1 rounded-chip text-xs font-semibold">
          Lv {radical.unlocked_at_level}
        </div>
      )}

      {/* Radical Character */}
      <div className="text-center mb-3 mt-6">
        <div className="text-5xl font-serif text-text mb-2">
          {radical.character}
        </div>
        <div className="text-sm text-text-muted font-medium">
          {radical.meaning}
        </div>
      </div>

      {/* Progress Bar */}
      {isUnlocked && mastery > 0 && (
        <div className="w-full bg-border rounded-full h-2 mb-2">
          <div
            className={`
              h-2 rounded-full
              ${mastery >= 90 ? 'bg-gradient-to-r from-success/40 to-success' :
                mastery >= 70 ? 'bg-gradient-to-r from-brand/40 to-brand' :
                mastery >= 50 ? 'bg-gradient-to-r from-warning/40 to-warning' :
                'bg-gradient-to-r from-border to-text-muted'
              }
            `}
            style={{ width: `${mastery}%` }}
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
 ? 'bg-warning'
 : 'bg-border'
 }`}
          />
        ))}
      </div>

      {/* Quick Actions */}
      {isUnlocked && (
        <div className="flex justify-between items-center text-xs text-text-muted mt-2 pt-2 border-t border-border">
          <button
            className="hover:text-brand transition-colors font-medium"
            onClick={(e) => {
              e.stopPropagation();
              onSelect(radical);
            }}
          >
            Practice
          </button>
          {radical.story && (
            <button className="hover:text-success transition-colors font-medium">
              Story
            </button>
          )}
          <button className="hover:text-brand transition-colors font-medium">
            Characters
          </button>
        </div>
      )}

      {/* Unlock Message */}
      {!isUnlocked && (
        <div className="text-center text-xs text-text-muted mt-2">
          Unlock at Level {radical.unlocked_at_level}
        </div>
      )}
    </div>
  );
}

