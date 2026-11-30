'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, Square, Volume2 } from 'lucide-react';

import { cn } from '@/lib/utils';
import type { ReadingSentenceView } from '@/lib/reading/shared';

/**
 * Sentence audio for a reading item.
 *
 * This is deliberately a small controller rather than the lesson timeline
 * player: a lesson has sections, a countdown and a transcript, while a reading
 * item only needs "play the text" and "replay this sentence". The commits are
 * one clip per sentence (`lib/audio/reading-audio.ts`), so replaying a Band 3
 * sentence does not mean re-hearing the whole passage.
 *
 * Honesty rule: a sentence with no committed clip is shown as unrecorded and
 * its button is disabled. We never fall back to browser speech as if it were
 * the recording; the ReadingAudioBar says how many clips are missing.
 */

type Speed = 0.75 | 1;

export interface ReadingAudioController {
  /** True while the whole text is playing sentence after sentence. */
  playingAll: boolean;
  /** Sentence index currently sounding, or null. */
  activeIndex: number | null;
  speed: Speed;
  setSpeed: (speed: Speed) => void;
  toggleAll: () => void;
  stop: () => void;
  playSentence: (sentence: ReadingSentenceView) => void;
}

export function useReadingAudio(sentences: ReadingSentenceView[]): ReadingAudioController {
  const [playingAll, setPlayingAll] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [speed, setSpeedState] = useState<Speed>(1);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const speedRef = useRef<Speed>(speed);
  const playingAllRef = useRef(false);
  const playIndexRef = useRef<(index: number) => void>(() => {});

  const withFile = useMemo(
    () => sentences.filter((sentence) => Boolean(sentence.file)),
    [sentences],
  );

  const element = useCallback((): HTMLAudioElement | null => {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    if (!audioRef.current) {
      const audio = new Audio();
      audio.preload = 'auto';
      audioRef.current = audio;
    }
    return audioRef.current;
  }, []);

  const stop = useCallback(() => {
    playingAllRef.current = false;
    setPlayingAll(false);
    setActiveIndex(null);
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
    }
  }, []);

  const playSentence = useCallback(
    (sentence: ReadingSentenceView) => {
      if (!sentence.file) return;
      stop();
      const audio = element();
      if (!audio) return;
      audio.src = sentence.file;
      audio.playbackRate = speedRef.current;
      audio.currentTime = 0;
      setActiveIndex(sentence.index);
      audio.onended = () => setActiveIndex(null);
      void audio.play().catch(() => {
        setActiveIndex(null);
      });
    },
    [element, stop],
  );

  const playFrom = useCallback(
    (startIndex: number) => {
      const ordered = withFile;
      const position = ordered.findIndex((sentence) => sentence.index >= startIndex);
      if (position === -1) {
        stop();
        return;
      }
      const sentence = ordered[position]!;
      const audio = element();
      if (!audio) {
        stop();
        return;
      }
      audio.src = sentence.file!;
      audio.playbackRate = speedRef.current;
      audio.currentTime = 0;
      setActiveIndex(sentence.index);
      audio.onended = () => {
        if (!playingAllRef.current) return;
        const next = ordered[position + 1];
        if (!next) {
          stop();
          return;
        }
        playIndexRef.current(next.index);
      };
      void audio.play().catch(() => {
        stop();
      });
    },
    [element, stop, withFile],
  );

  useEffect(() => {
    playIndexRef.current = playFrom;
  }, [playFrom]);

  const toggleAll = useCallback(() => {
    if (playingAllRef.current) {
      stop();
      return;
    }
    if (withFile.length === 0) return;
    playingAllRef.current = true;
    setPlayingAll(true);
    playFrom(withFile[0]!.index);
  }, [playFrom, stop, withFile]);

  const setSpeed = useCallback((next: Speed) => {
    speedRef.current = next;
    setSpeedState(next);
    const audio = audioRef.current;
    if (audio) audio.playbackRate = next;
  }, []);

  useEffect(() => {
    return () => {
      playingAllRef.current = false;
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.removeAttribute('src');
      }
    };
  }, []);

  return { playingAll, activeIndex, speed, setSpeed, toggleAll, stop, playSentence };
}

export function ReadingAudioBar({
  label,
  sentences,
  missing,
  controller,
}: {
  label: string;
  sentences: ReadingSentenceView[];
  missing: number;
  controller: ReadingAudioController;
}) {
  const recorded = sentences.filter((sentence) => Boolean(sentence.file)).length;
  const hasAudio = recorded > 0;

  return (
    <section
      aria-label="Listen to this text"
      className="rounded-chip border border-border bg-card p-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={controller.toggleAll}
          disabled={!hasAudio}
          className="inline-flex items-center gap-1.5 rounded-chip bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {controller.playingAll ? (
            <Pause className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Play className="h-4 w-4" aria-hidden="true" />
          )}
          {controller.playingAll ? 'Pause' : 'Play text'}
        </button>

        {controller.playingAll ? (
          <button
            type="button"
            onClick={controller.stop}
            className="inline-flex items-center gap-1.5 rounded-chip border border-border px-2.5 py-1 text-xs font-medium hover:bg-muted"
          >
            <Square className="h-3.5 w-3.5" aria-hidden="true" />
            Stop
          </button>
        ) : null}

        <span className="text-xs text-muted-foreground">
          {hasAudio ? `Read by ${label}` : 'No recording yet'}
        </span>

        <div className="ml-auto flex items-center gap-1" role="group" aria-label="Playback speed">
          {([0.75, 1] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => controller.setSpeed(value)}
              aria-pressed={controller.speed === value}
              className={cn(
                'rounded-chip border px-2 py-0.5 text-xs font-medium tabular-nums transition-colors',
                controller.speed === value
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border hover:bg-muted',
              )}
            >
              {value}×
            </button>
          ))}
        </div>
      </div>

      {missing > 0 ? (
        <p role="status" className="mt-3 text-xs leading-relaxed text-warning">
          {missing === sentences.length
            ? 'No audio has been generated for this text yet. The text is complete and free to read without it.'
            : `${missing} of ${sentences.length} sentences have no recording yet. This player never substitutes a browser voice for the committed audio.`}
        </p>
      ) : (
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
          Every sentence has a recording. Tap the speaker beside a sentence to replay it.
        </p>
      )}
    </section>
  );
}

export function SentenceAudioButton({
  sentence,
  controller,
}: {
  sentence: ReadingSentenceView;
  controller: ReadingAudioController;
}) {
  const active = controller.activeIndex === sentence.index;
  const recorded = Boolean(sentence.file);

  return (
    <button
      type="button"
      onClick={() => controller.playSentence(sentence)}
      disabled={!recorded}
      aria-label={
        recorded
          ? `Replay sentence ${sentence.index + 1}`
          : `Sentence ${sentence.index + 1} has no recording yet`
      }
      title={
        recorded
          ? `Replay sentence ${sentence.index + 1}`
          : 'No recording for this sentence yet'
      }
      className={cn(
        'ml-1 inline-flex h-5 w-5 translate-y-[1px] items-center justify-center rounded-full border align-baseline transition-colors',
        active
          ? 'border-primary bg-primary text-primary-foreground'
          : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground',
        !recorded && 'cursor-not-allowed opacity-40',
      )}
    >
      <Volume2 className="h-3 w-3" aria-hidden="true" />
    </button>
  );
}
