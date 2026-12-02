'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { m } from 'framer-motion';

import { GRID, countInk, maskFromStrokes, type InkMask, type Point } from '@/lib/writing/mask';
import { describeWriting, scoreWriting, type WritingScore } from '@/lib/writing/score';

/**
 * Writing drill: recall the character, write it, then be told what is wrong.
 *
 * This replaces a check that marked anything correct as long as one pixel had
 * been drawn, with the character shown underneath to trace. Now the character is
 * hidden while writing, and the attempt is compared to its shape by
 * `lib/writing/score.ts`. What it grades is form — not stroke order, not stroke
 * count, not direction. It says so in the UI, because a learner who is told
 * "your strokes went the wrong way" by a shape matcher has been lied to.
 *
 * The reference shape is rendered from the system CJK font, so the shape being
 * compared against is whatever this browser draws. That is acceptable for a
 * coarse form check; if no CJK font renders, the glyph comes out empty and the
 * attempt is refused rather than scored against nothing.
 */

const CANVAS_SIZE = 400;

const CJK_STACK =
  '"PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", "Noto Sans SC", "Source Han Sans SC", "Microsoft YaHei", serif';

interface WritingCanvasProps {
  onAnswer: (isCorrect: boolean) => void;
  /** The character to write. Takes precedence over `radical`, which is the older form. */
  character?: string;
  meaning?: string;
  pinyin?: string;
  radical?: { radical?: string; meaning?: string; pinyin?: string } | null;
}

type Phase = 'writing' | 'scored' | 'unscored';

/** Rasterise the character into the comparison grid using the browser's font. */
function renderCharacterMask(character: string): { mask: InkMask; cells: number } {
  const resolution = 128;
  const canvas = document.createElement('canvas');
  canvas.width = resolution;
  canvas.height = resolution;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const empty = { mask: maskFromStrokes([], GRID), cells: 0 };
  if (!ctx) return empty;

  // Black glyph on white is the offscreen comparison buffer, not UI colour: the
  // scorer thresholds on luminance, so these two must stay literal.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, resolution, resolution);
  ctx.fillStyle = '#000000';
  ctx.font = `92px ${CJK_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(character, resolution / 2, resolution / 2);

  const { data } = ctx.getImageData(0, 0, resolution, resolution);
  const cell = resolution / GRID;
  const mask: InkMask = { size: GRID, data: new Uint8Array(GRID * GRID) };
  for (let gy = 0; gy < GRID; gy += 1) {
    for (let gx = 0; gx < GRID; gx += 1) {
      // A cell is inked when any pixel under it is darker than half.
      let inked = false;
      for (let y = Math.floor(gy * cell); y < Math.floor((gy + 1) * cell) && !inked; y += 1) {
        for (let x = Math.floor(gx * cell); x < Math.floor((gx + 1) * cell); x += 1) {
          const index = (y * resolution + x) * 4;
          if ((data[index] ?? 255) < 128) {
            inked = true;
            break;
          }
        }
      }
      if (inked) mask.data[gy * GRID + gx] = 1;
    }
  }
  return { mask, cells: countInk(mask) };
}

/**
 * Writing ink. Canvas cannot use CSS variables, so the resolved --text token is
 * read at draw time. That keeps the stroke in the palette in every mode (ink in
 * light, paper in night ink, warm ink in the calm room) instead of a literal.
 */
function inkColor(): string {
  if (typeof document === 'undefined') return '#14181c';
  const value = getComputedStyle(document.documentElement).getPropertyValue('--text').trim();
  return value || '#14181c';
}

/** Draw a mask as small squares, for the "what was judged" strip. */
function MaskPreview({ mask, className }: { mask: InkMask; className: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cells = 64;

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, cells, cells);
    ctx.fillStyle = inkColor();
    const unit = cells / mask.size;
    for (let y = 0; y < mask.size; y += 1) {
      for (let x = 0; x < mask.size; x += 1) {
        if (!mask.data[y * mask.size + x]) continue;
        ctx.fillRect(x * unit, y * unit, unit, unit);
      }
    }
  }, [mask]);

  return <canvas ref={canvasRef} width={cells} height={cells} className={className} aria-hidden />;
}

export function WritingCanvas({ onAnswer, character: glyph, meaning, pinyin, radical }: WritingCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokesRef = useRef<Point[][]>([]);
  const drawingRef = useRef(false);

  const [hasInk, setHasInk] = useState(false);
  const [phase, setPhase] = useState<Phase>('writing');
  /*
   * "Check" disables itself when it scores the attempt, so the keyboard would
   * be dropped to <body> with the verdict rendered below the fold. Focus the
   * verdict; "Write it again" is then one Tab away.
   */
  const resultRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (phase === 'scored') resultRef.current?.focus({ preventScroll: true });
  }, [phase]);
  const [result, setResult] = useState<WritingScore | null>(null);
  const [unscored, setUnscored] = useState<string | null>(null);
  const [referenceVisible, setReferenceVisible] = useState(false);

  const character = glyph ?? radical?.radical ?? '';
  const label = meaning ?? radical?.meaning ?? '';
  const readAs = pinyin ?? radical?.pinyin ?? '';

  const reference = useMemo(() => {
    if (!character || typeof document === 'undefined') return null;
    return renderCharacterMask(character);
  }, [character]);

  const clearCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    strokesRef.current = [];
  }, []);

  const reset = useCallback(() => {
    clearCanvas();
    setHasInk(false);
    setPhase('writing');
    setResult(null);
    setUnscored(null);
    setReferenceVisible(false);
  }, [clearCanvas]);

  useEffect(() => {
    reset();
  }, [character, reset]);

  const toCanvas = (event: React.PointerEvent<HTMLCanvasElement>): Point => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * CANVAS_SIZE,
      y: ((event.clientY - rect.top) / rect.height) * CANVAS_SIZE,
    };
  };

  const startDrawing = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Capture is an optimisation for losing the pointer outside the canvas;
      // a browser that refuses it still draws fine without it.
    }
    const point = toCanvas(event);
    strokesRef.current.push([point]);
    drawingRef.current = true;
    ctx.strokeStyle = inkColor();
    ctx.lineWidth = 12;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(point.x, point.y);
    ctx.lineTo(point.x + 0.01, point.y);
    ctx.stroke();
    setHasInk(true);
  };

  const continueDrawing = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    const stroke = strokesRef.current[strokesRef.current.length - 1];
    if (!ctx || !stroke) return;
    const point = toCanvas(event);
    const previous = stroke[stroke.length - 1]!;
    stroke.push(point);
    ctx.beginPath();
    ctx.moveTo(previous.x, previous.y);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
  };

  const stopDrawing = () => {
    drawingRef.current = false;
  };

  const check = () => {
    const strokes = strokesRef.current.filter((stroke) => stroke.length > 0);
    if (strokes.length === 0) return;

    if (!reference || reference.cells < 8) {
      // A missing CJK font renders nothing, or tofu. Refusing is the only
      // honest answer: scoring against an empty shape would fail every learner.
      setPhase('unscored');
      setUnscored(
        'This browser could not draw the character, so the attempt was not scored. It is a font problem, not a problem with your writing.',
      );
      return;
    }

    const scale = GRID / CANVAS_SIZE;
    const drawn = maskFromStrokes(
      strokes.map((stroke) => stroke.map((point) => ({ x: point.x * scale, y: point.y * scale }))),
      GRID,
    );
    const scored = scoreWriting(reference.mask, drawn);
    setResult(scored);
    setPhase('scored');
    // An attempt made with the character showing is tracing, not recall, so it
    // is shown but not counted. Silent about it otherwise: the learner still
    // gets the shape feedback, which is the point of revealing.
    if (!referenceVisible) onAnswer(scored.verdict === 'match');
  };

  if (!character) {
    return (
      <div className="flex h-full items-center justify-center text-text-muted">
        Select a character to practise writing
      </div>
    );
  }

  const showReference = referenceVisible || phase === 'scored';

  return (
    <div className="flex h-full flex-col items-center justify-center space-y-5">
      <div className="text-center">
        <h3 className="mb-1 text-2xl font-bold text-text">Write the character</h3>
        {label && (
          <div className="text-sm text-text-muted">
            {label}
            {readAs ? ` · ${readAs}` : ''}
          </div>
        )}
        <p className="mt-2 text-xs text-text-muted">
          From memory. The character is checked against its shape, not stroke order.
        </p>
      </div>

      <div className="relative w-full max-w-[400px]">
        <canvas
          ref={canvasRef}
          width={CANVAS_SIZE}
          height={CANVAS_SIZE}
          onPointerDown={startDrawing}
          onPointerMove={continueDrawing}
          onPointerUp={stopDrawing}
          onPointerCancel={stopDrawing}
          /*
           * The backing store stays 400x400 (the scorer's grid is measured
           * against it), but the CSS box is fluid: a fixed 400 px canvas plus
           * its border was 402 px wide and overflowed a 390 px phone by 6 px.
           * Pointer positions are already normalised by `rect.width`, so
           * drawing stays accurate at any rendered size.
           */
          className="aspect-square w-full touch-none rounded-chip border border-border bg-surface"
          aria-label="Writing canvas"
        />
        {showReference && character && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span
              className="select-none font-serif text-[16rem] leading-none text-text-muted opacity-25"
              style={{ fontFamily: CJK_STACK }}
            >
              {character}
            </span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3">
        <button
          onClick={reset}
          className="rounded-chip bg-text-muted px-6 py-2 text-background hover:bg-text-muted/90"
        >
          Clear
        </button>
        <button
          onClick={() => setReferenceVisible(true)}
          disabled={phase !== 'writing'}
          className="rounded-chip border border-border px-4 py-2 text-sm text-text hover:bg-surface disabled:opacity-40"
        >
          Show me
        </button>
        <button
          onClick={check}
          disabled={!hasInk || phase !== 'writing'}
          className={`rounded-chip px-6 py-2 font-semibold transition-colors ${
 hasInk && phase === 'writing'
 ? 'bg-success text-on-success hover:bg-success/90'
 : 'cursor-not-allowed bg-border text-text-muted'
 }`}
        >
          Check
        </button>
      </div>

      {phase === 'unscored' && unscored && (
        <p className="max-w-md text-center text-sm text-warning">{unscored}</p>
      )}

      {phase === 'scored' && result && (
        <m.div
          ref={resultRef}
          tabIndex={-1}
          role="status"
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md rounded-panel border border-border p-4 outline-none"
        >
          <div className="flex items-baseline justify-between">
            <span
              className={`font-bold ${
 result.verdict === 'match'
 ? 'text-success'
 : result.verdict === 'close'
 ? 'text-warning'
 : 'text-danger'
 }`}
            >
              {result.verdict === 'match' ? 'That is the character' : result.verdict === 'close' ? 'Nearly' : 'Not yet'}
            </span>
            <span className="text-xs text-text-muted">
              {result.score}/100 · form only
            </span>
          </div>
          <p className="mt-1 text-sm text-text">{describeWriting(result)}</p>
          {referenceVisible && (
            <p className="mt-1 text-xs text-text-muted">
              The character was showing, so this attempt was not counted.
            </p>
          )}
          {result.reasons.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-text-muted">
              {result.reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          )}
          <div className="mt-3 flex items-center gap-4">
            <figure className="text-center">
              <MaskPreview mask={reference!.mask} className="h-16 w-16 rounded-chip border border-border" />
              <figcaption className="mt-1 text-[10px] text-text-muted">the character</figcaption>
            </figure>
            <figure className="text-center">
              <MaskPreview mask={result.ink} className="h-16 w-16 rounded-chip border border-border" />
              <figcaption className="mt-1 text-[10px] text-text-muted">your writing</figcaption>
            </figure>
          </div>
          <button
            onClick={reset}
            className="mt-3 rounded-chip bg-brand px-4 py-2 text-sm font-medium text-brand-contrast hover:bg-brand/90"
          >
            Write it again from memory
          </button>
        </m.div>
      )}
    </div>
  );
}
