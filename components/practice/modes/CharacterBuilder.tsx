'use client';

import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Check, X, Eye, RotateCcw } from 'lucide-react';

interface CharacterBuilderProps {
  onAnswer: (isCorrect: boolean) => void;
  radical?: any;
}

type Status = 'idle' | 'correct' | 'wrong';

/** `common_characters` arrives as an array, a JSON string, or a comma list. */
function parseCharacters(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter(Boolean);
  if (typeof value !== 'string') return [];
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.filter(Boolean);
  } catch {
    // Not JSON: fall through to the comma-separated form.
  }
  return value
    .split(/[,，]/)
    .map((c) => c.trim())
    .filter(Boolean);
}

/**
 * Find the radical in a character.
 *
 * One radical, one answer. The earlier version collected a set of taps and then
 * either cleared the board on a correct answer or did nothing whatsoever on a
 * wrong one, so an incorrect attempt was indistinguishable from a miss-tap.
 * A wrong answer now says so and offers another go, and "Show me" reveals the
 * answer instead of silently scoring it.
 *
 * What this grades is membership — does this character use this radical. It
 * does not grade how the character is assembled, because no decomposition data
 * ships with the app, and inventing one would teach characters that do not exist.
 */
export function CharacterBuilder({ onAnswer, radical }: CharacterBuilderProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>('idle');
  const [revealed, setRevealed] = useState(false);
  const [targetIndex, setTargetIndex] = useState(0);
  const [targets, setTargets] = useState<string[]>([]);
  const [available, setAvailable] = useState<string[]>([]);

  const radicalChar: string = radical?.radical || radical?.character || '';

  useEffect(() => {
    if (!radical) return;

    const characters = parseCharacters(radical.common_characters);
    setTargets(characters.length > 0 ? characters : [radicalChar]);
    setTargetIndex(0);
    setSelected(null);
    setStatus('idle');
    setRevealed(false);

    const pool = [
      radicalChar,
      '人', '口', '手', '日', '月', '水', '火', '木', '女', '子', '心', '目', '大', '小',
    ]
      .filter((v, i, a) => Boolean(v) && a.indexOf(v) === i)
      .slice(0, 8);
    setAvailable(pool);
  }, [radical, radicalChar]);

  if (!radical) {
    return (
      <div className="flex items-center justify-center h-full text-text-muted">
        Select a radical to start building characters
      </div>
    );
  }

  const targetCharacter = targets[targetIndex] ?? radicalChar;

  const checkAnswer = () => {
    if (!selected || status === 'correct' || revealed) return;
    const isCorrect = selected === radicalChar;
    setStatus(isCorrect ? 'correct' : 'wrong');
    onAnswer(isCorrect);

    if (isCorrect) {
      setTimeout(() => {
        setStatus('idle');
        setSelected(null);
        setRevealed(false);
        setTargetIndex((i) => (targets.length > 1 ? (i + 1) % targets.length : i));
      }, 1400);
    }
  };

  const tryAgain = () => {
    setStatus('idle');
    setSelected(null);
    setRevealed(false);
  };

  const showMe = () => {
    if (status !== 'idle') return;
    setRevealed(true);
    setSelected(radicalChar);
  };

  return (
    <div className="flex flex-col items-center justify-center h-full space-y-6">
      <div className="text-center">
        <h3 className="text-2xl font-bold mb-2 text-text">
          Which radical is in this character?
        </h3>
        <div className="text-6xl font-serif text-text mb-2">{targetCharacter}</div>
        <div className="text-sm text-text-muted">
          Tap the radical it uses, then check.
        </div>
      </div>

      {/* Answer slot */}
      <div className="min-h-[88px] w-full max-w-md rounded-chip border border-dashed border-border p-4 flex items-center justify-center">
        <AnimatePresence mode="wait">
          {selected ? (
            <motion.div
              key={selected}
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.6, opacity: 0 }}
              className="text-4xl font-serif rounded-chip bg-brand/10 px-6 py-2"
            >
              {selected}
            </motion.div>
          ) : (
            <div className="text-text-muted">Your answer</div>
          )}
        </AnimatePresence>
      </div>

      {/* Choices */}
      <div className="grid grid-cols-4 gap-4 w-full max-w-md">
        {available.map((option) => {
          const isSelected = selected === option;
          const isAnswer = option === radicalChar;
          const showAnswer = (revealed || status !== 'idle') && isAnswer;
          return (
            <motion.button
              key={option}
              onClick={() => status === 'idle' && !revealed && setSelected(option)}
              disabled={status !== 'idle' || revealed}
              aria-pressed={isSelected}
              className={`
 text-3xl font-serif p-4 rounded-chip transition-colors
 ${showAnswer
 ? 'bg-success text-on-success shadow-panel'
 : isSelected && status === 'wrong'
 ? 'bg-danger text-on-success shadow-panel'
 : isSelected
 ? 'bg-brand text-brand-contrast shadow-panel'
 : 'bg-surface text-text hover:bg-border'
 }
 ${status !== 'idle' || revealed ? 'cursor-default' : ''}
`}
              whileHover={status === 'idle' && !revealed ? { scale: 1.06 } : undefined}
              whileTap={status === 'idle' && !revealed ? { scale: 0.95 } : undefined}
            >
              {option}
            </motion.button>
          );
        })}
      </div>

      {/* Verdict */}
      <div role="status" aria-live="polite" className="min-h-[28px] text-center">
        {status === 'correct' && (
          <span className="inline-flex items-center gap-2 font-semibold text-success">
            <Check className="h-5 w-5" aria-hidden="true" />
            Correct. {targetCharacter} uses {radicalChar}.
          </span>
        )}
        {status === 'wrong' && (
          <span className="inline-flex items-center gap-2 font-semibold text-danger">
            <X className="h-5 w-5" aria-hidden="true" />
            Not quite. Try another radical.
          </span>
        )}
        {revealed && status === 'idle' && (
          <span className="text-text-muted">
            {targetCharacter} uses {radicalChar}. Try the next one yourself.
          </span>
        )}
      </div>

      {/* Controls */}
      {status !== 'correct' && (
        <div className="flex items-center gap-3">
          <button
            onClick={checkAnswer}
            disabled={!selected || revealed}
            className="px-6 py-3 rounded-chip font-semibold shadow-panel transition-colors bg-success text-on-success hover:bg-success/90 disabled:cursor-not-allowed disabled:bg-border disabled:text-text-muted"
          >
            Check answer
          </button>
          {status === 'wrong' ? (
            <button
              onClick={tryAgain}
              className="inline-flex items-center gap-2 px-4 py-3 rounded-chip bg-surface text-text transition-colors hover:bg-border"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Try again
            </button>
          ) : (
            <button
              onClick={showMe}
              disabled={revealed}
              className="inline-flex items-center gap-2 px-4 py-3 rounded-chip bg-surface text-text transition-colors hover:bg-border disabled:opacity-50"
            >
              <Eye className="h-4 w-4" aria-hidden="true" />
              Show me
            </button>
          )}
        </div>
      )}
    </div>
  );
}
