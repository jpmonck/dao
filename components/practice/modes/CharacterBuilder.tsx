'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { m, AnimatePresence } from 'framer-motion';
import { Check, X, Eye, RotateCcw } from 'lucide-react';

import { RADICALS } from '@/lib/practice/radicals';
import { buildableCharacters, decompositionFor } from '@/lib/practice/decompositions';

interface CharacterBuilderProps {
  onAnswer: (isCorrect: boolean) => void;
  radical?: any;
}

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

const RADICAL_IDS = RADICALS.map((entry) => entry.id);

/**
 * Character builder.
 *
 * Where a decomposition exists (`content/practice/decompositions.json`), the
 * learner assembles the character from the radicals it is made of, tapping one
 * tile per piece — `林` really is `木` twice. Where it does not, the drill falls
 * back to naming the radical in the character, which is the only thing the
 * corpus can answer for it.
 *
 * No decomposition dataset ships with this app, so the table is curated and
 * narrow: a character only appears here when every piece is a radical the
 * learner has already met. `lib/practice/decompositions.ts` enforces that and
 * `decompositions.test.ts` holds it to the corpus.
 */
export function CharacterBuilder({ onAnswer, radical }: CharacterBuilderProps) {
  const radicalChar: string = radical?.radical || radical?.character || '';
  const characters = useMemo(
    () => parseCharacters(radical?.common_characters),
    [radical],
  );
  const buildable = useMemo(() => buildableCharacters(characters), [characters]);

  if (!radical) {
    return (
      <div className="flex items-center justify-center h-full text-text-muted">
        Select a radical to start building characters
      </div>
    );
  }

  if (buildable.length > 0) {
    return (
      <BuildDrill key={buildable.join('')} targets={buildable} onAnswer={onAnswer} />
    );
  }

  return (
    <FindDrill
      key={characters.join('')}
      targets={characters.length > 0 ? characters : [radicalChar]}
      radicalChar={radicalChar}
      onAnswer={onAnswer}
    />
  );
}

type Status = 'idle' | 'correct' | 'wrong';

interface DrillProps {
  targets: string[];
  onAnswer: (isCorrect: boolean) => void;
}

interface FindDrillProps extends DrillProps {
  radicalChar: string;
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function BuildDrill({ targets, onAnswer }: DrillProps) {
  const [index, setIndex] = useState(0);
  const [round, setRound] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [status, setStatus] = useState<Status>('idle');
  const [revealed, setRevealed] = useState(false);
  const [tiles, setTiles] = useState<string[]>([]);

  const target = targets[index] ?? targets[0];
  const components = decompositionFor(target) ?? [];

  /*
   * A correct answer removes the "Check answer" row and disables every tile,
   * so the keyboard would fall to <body> for the 1.5 s before the next target.
   * Focus the verdict that was just earned, then the first tile of the round
   * that replaces it.
   */
  const verdictRef = useRef<HTMLDivElement | null>(null);
  const firstTileRef = useRef<HTMLButtonElement | null>(null);
  const advanced = useRef(false);

  useEffect(() => {
    if (status === 'correct') verdictRef.current?.focus({ preventScroll: true });
  }, [status]);

  useEffect(() => {
    if (!advanced.current) {
      advanced.current = true;
      return;
    }
    firstTileRef.current?.focus({ preventScroll: true });
  }, [round]);

  useEffect(() => {
    // The component tiles must all be present; the rest are plausible company,
    // so the answer is not simply "tap every tile".
    const needed = [...new Set(components)];
    const distractors = shuffle(
      RADICAL_IDS.filter((id) => !needed.includes(id)),
    ).slice(0, Math.max(8 - needed.length, 2));
    setTiles(shuffle([...needed, ...distractors]));
    setSelected([]);
    setStatus('idle');
    setRevealed(false);
    // `round` advances after a correct answer, including when there is only one
    // target, where `index` would not change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, round, target]);

  const tap = (id: string) => {
    if (status !== 'idle' || revealed) return;
    setSelected((prev) => (prev.length >= components.length ? prev : [...prev, id]));
  };

  const removeAt = (at: number) => {
    if (status !== 'idle' || revealed) return;
    setSelected((prev) => prev.filter((_, i) => i !== at));
  };

  const check = () => {
    if (status === 'correct' || revealed) return;
    const answer = [...selected].sort().join('');
    const wanted = [...components].sort().join('');
    const isCorrect = answer === wanted;
    setStatus(isCorrect ? 'correct' : 'wrong');
    onAnswer(isCorrect);

    if (isCorrect) {
      setTimeout(() => {
        setRound((r) => r + 1);
        setIndex((i) => (targets.length > 1 ? (i + 1) % targets.length : i));
      }, 1500);
    }
  };

  const showMe = () => {
    if (status !== 'idle') return;
    setRevealed(true);
    setSelected(components.map((c) => c));
  };

  const tryAgain = () => {
    setStatus('idle');
    setSelected([]);
    setRevealed(false);
  };

  /* Slots follow the learner's taps, so a wrong attempt of the right length is
     still visible. Padding keeps the outline stable while they build it up. */
  const slots = Math.max(components.length, selected.length);

  return (
    <div className="flex flex-col items-center justify-center h-full space-y-6">
      <div className="text-center">
        <h3 className="text-2xl font-bold mb-2 text-text">Build this character</h3>
        <div className="text-6xl font-serif text-text mb-2">{target}</div>
        <div className="text-sm text-text-muted">
          Tap the radicals it is made of, in any order.
        </div>
      </div>

      {/* Answer slots */}
      <div className="flex min-h-[88px] w-full max-w-md flex-wrap items-center justify-center gap-3 rounded-chip border border-dashed border-border p-4">
        {Array.from({ length: slots }, (_, at) => {
          const filled = selected[at];
          // Never colour by whether the set is right before it has been
          // checked — that hands the answer over mid-attempt.
          const tone =
            status === 'correct'
              ? 'bg-success text-on-success'
              : status === 'wrong'
              ? 'bg-danger text-on-success'
              : filled
              ? 'bg-brand text-brand-contrast'
              : 'border border-border text-text-muted';
          return (
            <button
              key={at}
              onClick={() => filled && removeAt(at)}
              disabled={!filled}
              aria-label={filled ? `Remove ${filled}` : 'Empty slot'}
              className={`flex h-16 w-16 items-center justify-center rounded-chip text-3xl font-serif transition-colors ${tone}`}
            >
              {filled ?? ''}
            </button>
          );
        })}
      </div>

      {/* Tiles */}
      <div className="grid grid-cols-4 gap-3 w-full max-w-md">
        {tiles.map((id) => (
          <m.button
            key={id}
            ref={id === tiles[0] ? firstTileRef : undefined}
            onClick={() => tap(id)}
            disabled={status !== 'idle' || revealed}
            whileHover={status === 'idle' && !revealed ? { scale: 1.06 } : undefined}
            whileTap={status === 'idle' && !revealed ? { scale: 0.95 } : undefined}
            className="rounded-chip bg-surface p-4 text-3xl font-serif text-text transition-colors hover:bg-border disabled:cursor-default"
          >
            {id}
          </m.button>
        ))}
      </div>

      {/* Verdict */}
      <div
        ref={verdictRef}
        tabIndex={-1}
        role="status"
        aria-live="polite"
        className="min-h-[28px] text-center outline-none"
      >
        {status === 'correct' && (
          <span className="inline-flex items-center gap-2 font-semibold text-success">
            <Check className="h-5 w-5" aria-hidden="true" />
            Correct. {components.join(' + ')} = {target}.
          </span>
        )}
        {status === 'wrong' && (
          <span className="inline-flex items-center gap-2 font-semibold text-danger">
            <X className="h-5 w-5" aria-hidden="true" />
            Not quite — {target} is not made of those.
          </span>
        )}
        {revealed && status === 'idle' && (
          <span className="text-text-muted">
            {components.join(' + ')} = {target}. Try the next one yourself.
          </span>
        )}
      </div>

      {/* Controls */}
      {status !== 'correct' && (
        <div className="flex items-center gap-3">
          <button
            onClick={check}
            disabled={selected.length === 0 || revealed}
            className="rounded-chip bg-success px-6 py-3 font-semibold text-on-success shadow-panel transition-colors hover:bg-success/90 disabled:cursor-not-allowed disabled:bg-border disabled:text-text-muted"
          >
            Check answer
          </button>
          {status === 'wrong' ? (
            <button
              onClick={tryAgain}
              className="inline-flex items-center gap-2 rounded-chip bg-surface px-4 py-3 text-text transition-colors hover:bg-border"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Try again
            </button>
          ) : (
            <button
              onClick={showMe}
              disabled={revealed}
              className="inline-flex items-center gap-2 rounded-chip bg-surface px-4 py-3 text-text transition-colors hover:bg-border disabled:opacity-50"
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

function FindDrill({ targets, radicalChar, onAnswer }: FindDrillProps) {
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>('idle');
  const [revealed, setRevealed] = useState(false);

  const target = targets[index] ?? targets[0];

  /*
   * Same hand-off as the build drill: the correct answer disables the tiles
   * and hides the controls, then resets after 1.4 s. Announce the verdict, and
   * come back to the first tile when the next target is ready.
   */
  const verdictRef = useRef<HTMLDivElement | null>(null);
  const firstOptionRef = useRef<HTMLButtonElement | null>(null);
  const wasCorrect = useRef(false);

  useEffect(() => {
    if (status === 'correct') {
      wasCorrect.current = true;
      verdictRef.current?.focus({ preventScroll: true });
    } else if (status === 'idle' && wasCorrect.current) {
      wasCorrect.current = false;
      firstOptionRef.current?.focus({ preventScroll: true });
    }
  }, [status]);

  const options = useMemo(() => {
    const others = shuffle(RADICAL_IDS.filter((id) => id !== radicalChar)).slice(0, 7);
    return shuffle([radicalChar, ...others]);
  }, [radicalChar]);

  const check = () => {
    if (!selected || status === 'correct' || revealed) return;
    const isCorrect = selected === radicalChar;
    setStatus(isCorrect ? 'correct' : 'wrong');
    onAnswer(isCorrect);

    if (isCorrect) {
      setTimeout(() => {
        setStatus('idle');
        setSelected(null);
        setRevealed(false);
        setIndex((i) => (targets.length > 1 ? (i + 1) % targets.length : i));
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
        <div className="text-6xl font-serif text-text mb-2">{target}</div>
        <div className="text-sm text-text-muted">
          No pieces for this one yet — name the radical it uses.
        </div>
      </div>

      <div className="min-h-[88px] w-full max-w-md rounded-chip border border-dashed border-border p-4 flex items-center justify-center">
        <AnimatePresence mode="wait">
          {selected ? (
            <m.div
              key={selected}
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.6, opacity: 0 }}
              className="text-4xl font-serif rounded-chip bg-brand/10 px-6 py-2"
            >
              {selected}
            </m.div>
          ) : (
            <div className="text-text-muted">Your answer</div>
          )}
        </AnimatePresence>
      </div>

      <div className="grid grid-cols-4 gap-4 w-full max-w-md">
        {options.map((option) => {
          const isSelected = selected === option;
          const showAnswer = (revealed || status !== 'idle') && option === radicalChar;
          return (
            <m.button
              key={option}
              ref={option === options[0] ? firstOptionRef : undefined}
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
            </m.button>
          );
        })}
      </div>

      <div
        ref={verdictRef}
        tabIndex={-1}
        role="status"
        aria-live="polite"
        className="min-h-[28px] text-center outline-none"
      >
        {status === 'correct' && (
          <span className="inline-flex items-center gap-2 font-semibold text-success">
            <Check className="h-5 w-5" aria-hidden="true" />
            Correct. {target} uses {radicalChar}.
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
            {target} uses {radicalChar}. Try the next one yourself.
          </span>
        )}
      </div>

      {status !== 'correct' && (
        <div className="flex items-center gap-3">
          <button
            onClick={check}
            disabled={!selected || revealed}
            className="rounded-chip bg-success px-6 py-3 font-semibold text-on-success shadow-panel transition-colors hover:bg-success/90 disabled:cursor-not-allowed disabled:bg-border disabled:text-text-muted"
          >
            Check answer
          </button>
          {status === 'wrong' ? (
            <button
              onClick={tryAgain}
              className="inline-flex items-center gap-2 rounded-chip bg-surface px-4 py-3 text-text transition-colors hover:bg-border"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Try again
            </button>
          ) : (
            <button
              onClick={showMe}
              disabled={revealed}
              className="inline-flex items-center gap-2 rounded-chip bg-surface px-4 py-3 text-text transition-colors hover:bg-border disabled:opacity-50"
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
