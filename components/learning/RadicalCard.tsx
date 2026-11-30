'use client';

import { Lock, Unlock, Star, TrendingUp } from 'lucide-react';

interface RadicalCardProps {
  radical: {
    id: string;
    character: string;
    meaning: string;
    story?: string;
    /** Correct / practised, 0–100. Shown as a number, never as a verdict. */
    accuracy?: number;
    /** Earned mastery (`isMastered`), not a threshold on the percentage. */
    mastered?: boolean;
    unlocked: boolean;
    difficulty_level: number;
    unlocked_at_level: number;
  };
  onSelect: (radical: any) => void;
  userLevel?: number;
}

export function RadicalCard({ radical, onSelect, userLevel = 1 }: RadicalCardProps) {
  const isUnlocked = radical.unlocked && userLevel >= radical.unlocked_at_level;
  const accuracy = radical.accuracy || 0;
  const mastered = radical.mastered === true;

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
 ? 'bg-surface border-brand/30 shadow-panel hover:border-brand'
 : 'bg-surface border-border opacity-60 cursor-not-allowed'
 }`}
      onClick={handleClick}
    >
      {/* Accuracy Indicator — the star is the earned verdict, not 90%. */}
      {isUnlocked && accuracy > 0 && (
        <div className="absolute -top-2 -right-2 z-10">
          <div className="relative">
            <div className={`
              w-10 h-10 rounded-full flex items-center justify-center text-brand-contrast text-xs font-bold
              ${mastered ? 'bg-success' :
                accuracy >= 70 ? 'bg-brand' :
                accuracy >= 50 ? 'bg-warning' :
                'bg-gradient-to-r from-border to-text-muted'
              }
            `}>
              {accuracy}%
            </div>
            {mastered && (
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
      {isUnlocked && accuracy > 0 && (
        <div className="w-full bg-border rounded-full h-2 mb-2">
          <div
            className={`
              h-2 rounded-full
              ${mastered ? 'bg-gradient-to-r from-success/40 to-success' :
                accuracy >= 70 ? 'bg-gradient-to-r from-brand/40 to-brand' :
                accuracy >= 50 ? 'bg-gradient-to-r from-warning/40 to-warning' :
                'bg-gradient-to-r from-border to-text-muted'
              }
            `}
            style={{ width: `${accuracy}%` }}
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

