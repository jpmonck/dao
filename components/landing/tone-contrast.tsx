'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * The four tones of one syllable, actually audible.
 *
 * This is the whole argument of the product in one control: 妈, 麻, 马 and 骂 are
 * the same syllable and four different words, and no amount of prose convinces
 * someone of that the way hearing it does. The clips are the pre-rendered
 * multi-talker audio in `public/audio/tone-voices`, chosen at build time on the
 * server and passed in as plain strings, so this component imports nothing.
 *
 * One `Audio` element is reused rather than four: pressing the second tone while
 * the first plays must stop the first, and a single element makes that the only
 * possible behaviour instead of something to remember to cancel.
 */

export interface ToneClip {
  tone: 1 | 2 | 3 | 4;
  hanzi: string;
  pinyin: string;
  gloss: string;
  audio: string;
}

/**
 * Chao tone letters on a five-level pitch scale: 55 level, 35 rising, 214
 * dipping, 51 falling. Drawn rather than typed, because "dipping" is a claim
 * about shape and the shape is the thing being taught.
 */
const CONTOURS: Record<number, string> = {
  1: 'M2 3.5 H22',
  2: 'M2 12.5 Q13 11 22 3.5',
  3: 'M2 8 Q9 15 22 4',
  4: 'M2 3.5 Q13 6 22 13.5',
};

const TONE_NAME: Record<number, string> = {
  1: '1st — high and level',
  2: '2nd — rising',
  3: '3rd — dips then rises',
  4: '4th — falling',
};

export function ToneContrast({ rows }: { rows: ToneClip[] }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState<number | null>(null);
  const [failed, setFailed] = useState<boolean>(false);

  useEffect(() => {
    const element = audioRef.current;
    if (!element) {
      audioRef.current = new Audio();
    }
    const current = audioRef.current;
    if (!current) return;

    const settle = () => setPlaying(null);
    current.addEventListener('ended', settle);
    current.addEventListener('error', settle);
    return () => {
      current.pause();
      current.removeEventListener('ended', settle);
      current.removeEventListener('error', settle);
    };
  }, []);

  const play = useCallback((row: ToneClip) => {
    const element = audioRef.current;
    if (!element) return;
    // Tapping the tone that is already sounding stops it.
    if (playing === row.tone) {
      element.pause();
      setPlaying(null);
      return;
    }
    setFailed(false);
    element.src = row.audio;
    setPlaying(row.tone);
    void element.play().catch(() => {
      // Autoplay policy or a missing clip: the row simply stops claiming to be
      // playing. There is no second, fake sound to fall back on.
      setPlaying(null);
      setFailed(true);
    });
  }, [playing]);

  return (
    <div>
      <ul className="divide-y divide-border">
        {rows.map((row) => {
          const isPlaying = playing === row.tone;
          return (
            <li key={row.tone}>
              <button
                type="button"
                onClick={() => play(row)}
                aria-pressed={isPlaying}
                className="group flex w-full items-center gap-3.5 py-2.5 text-left pointer-coarse:min-h-12"
              >
                <span
                  aria-hidden="true"
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-colors ${
                    isPlaying
                      ? 'border-brand bg-brand text-brand-contrast'
                      : 'border-border bg-surface text-text-muted group-hover:border-text group-hover:text-text'
                  }`}
                >
                  {isPlaying ? <PauseGlyph /> : <PlayGlyph />}
                </span>
                <span lang="zh-CN" className="font-display text-2xl leading-none">
                  {row.hanzi}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-small font-medium leading-tight">
                    {row.pinyin}
                  </span>
                  <span className="block truncate text-caption leading-tight text-text-muted">
                    {row.gloss}
                  </span>
                </span>
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 16"
                  className="h-4 w-6 shrink-0 text-text-muted"
                  fill="none"
                >
                  <path
                    d={CONTOURS[row.tone]}
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                  />
                </svg>
                <span className="sr-only">{TONE_NAME[row.tone]}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {failed && (
        <p role="status" className="mt-2 text-caption leading-relaxed text-text-muted">
          The clip did not load. The drill has the same four tones with a
          different voice each round.
        </p>
      )}
    </div>
  );
}

function PlayGlyph() {
  return (
    <svg aria-hidden="true" viewBox="0 0 12 12" className="h-3 w-3" fill="currentColor">
      <path d="M3 1.6v8.8L10 6z" />
    </svg>
  );
}

function PauseGlyph() {
  return (
    <svg aria-hidden="true" viewBox="0 0 12 12" className="h-3 w-3" fill="currentColor">
      <path d="M3 1.5h2.2v9H3zM6.8 1.5H9v9H6.8z" />
    </svg>
  );
}
