'use client';

import { Lock, Unlock, Star } from 'lucide-react';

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

/**
 * One radical, as a single button.
 *
 * It used to be a `<div onClick>` with three `<button>`s inside, two of which
 * had no handler at all: "Story" and "Characters" were decoration that looked
 * pressable, and the card itself could not be reached from a keyboard. A card
 * that opens the radical is one action, so it is one button — the whole card —
 * and the inner "quick actions" are gone rather than being wired to the same
 * handler three times.
 *
 * A locked card is also no longer dimmed with `opacity-60`. That halved the
 * contrast of every label inside it (2.54:1 for the meaning), which is exactly
 * the text a learner needs in order to understand why it is locked. Locked is
 * now a surface and a sentence, not a fading effect.
 */
export function RadicalCard({ radical, onSelect, userLevel = 1 }: RadicalCardProps) {
  const isUnlocked = radical.unlocked && userLevel >= radical.unlocked_at_level;
  const accuracy = radical.accuracy || 0;
  const mastered = radical.mastered === true;

  const label = isUnlocked
    ? `${radical.character}, ${radical.meaning}`
    : `${radical.character}, ${radical.meaning}, locked until level ${radical.unlocked_at_level}`;

  return (
    <button
      type="button"
      onClick={() => onSelect(radical)}
      disabled={!isUnlocked}
      aria-label={label}
      className={`
 relative w-full p-4 rounded-panel border text-left transition-colors
 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background
 ${isUnlocked
 ? 'bg-surface border-brand/30 shadow-panel hover:border-brand cursor-pointer'
 : 'bg-surface-raised border-border cursor-not-allowed'
 }`}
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
                'bg-text-muted'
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
          <Unlock className="w-4 h-4 text-success" aria-hidden="true" />
        ) : (
          <Lock className="w-4 h-4 text-text-muted" aria-hidden="true" />
        )}
      </div>

      {/* Level Requirement Badge */}
      {!isUnlocked && (
        <div className="absolute top-2 right-2 bg-border px-2 py-1 rounded-chip text-xs font-semibold text-text">
          Lv {radical.unlocked_at_level}
        </div>
      )}

      {/* Radical Character */}
      <div className="text-center mb-3 mt-6">
        <div className="text-5xl font-serif text-text mb-2" lang="zh-CN">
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
                'bg-text-muted'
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

      {/* Unlock Message */}
      {!isUnlocked && (
        <div className="text-center text-xs text-text-muted mt-2">
          Unlock at Level {radical.unlocked_at_level}
        </div>
      )}
    </button>
  );
}
