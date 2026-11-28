/**
 * Ink masks: the shape of what somebody wrote, as a small binary grid.
 *
 * A writing drill needs to answer one question — does the ink match the
 * character — without a model, a network call, or a stroke database. It does
 * that by reducing both to the same normalised grid and comparing the grids.
 *
 * Normalisation is the whole design, and it is where a naive implementation
 * fails. If each mask is scaled to fill the square independently, a single
 * vertical line becomes a wide bar and scores well against any character with a
 * vertical stroke. So scaling preserves aspect ratio: a line stays thin, a small
 * character is forgiven its size, but the shape has to be the shape.
 */

/** Edge of the comparison grid. 32 is small enough to compare cheaply and fine
 * enough to keep strokes apart; measured on the tests below, finer grids change
 * no verdict and cost more. */
export const GRID = 32;

/** Margin in cells kept empty, so ink at the very edge is not clipped. */
export const MARGIN = 2;

export interface InkMask {
  size: number;
  /** Row-major, 1 = ink. */
  data: Uint8Array;
}

export interface Point {
  x: number;
  y: number;
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function emptyMask(size = GRID): InkMask {
  return { size, data: new Uint8Array(size * size) };
}

export function inkAt(mask: InkMask, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= mask.size || y >= mask.size) return false;
  return mask.data[y * mask.size + x] === 1;
}

export function countInk(mask: InkMask): number {
  let total = 0;
  for (let index = 0; index < mask.data.length; index += 1) if (mask.data[index]) total += 1;
  return total;
}

/** Bounding box of the ink, or `null` when there is none. */
export function inkBounds(mask: InkMask): Bounds | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let y = 0; y < mask.size; y += 1) {
    for (let x = 0; x < mask.size; x += 1) {
      if (!inkAt(mask, x, y)) continue;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  return minX === Infinity ? null : { minX, minY, maxX, maxY };
}

/**
 * Rasterise polylines into a mask of the given size.
 *
 * Segmentation is per unit step along each segment, which is enough for a
 * 32-cell grid: the browser canvas is downsampled from 400 px, so a gap smaller
 * than one cell is invisible by construction.
 */
export function maskFromStrokes(strokes: ReadonlyArray<ReadonlyArray<Point>>, size = GRID): InkMask {
  const mask = emptyMask(size);
  const plot = (x: number, y: number) => {
    const px = Math.round(x);
    const py = Math.round(y);
    if (px < 0 || py < 0 || px >= size || py >= size) return;
    mask.data[py * size + px] = 1;
  };
  for (const stroke of strokes) {
    for (let index = 1; index < stroke.length; index += 1) {
      const from = stroke[index - 1]!;
      const to = stroke[index]!;
      const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y)));
      for (let step = 0; step <= steps; step += 1) {
        plot(from.x + ((to.x - from.x) * step) / steps, from.y + ((to.y - from.y) * step) / steps);
      }
    }
    if (stroke.length === 1) plot(stroke[0]!.x, stroke[0]!.y);
  }
  return mask;
}

/**
 * Distance, in cells, from every cell to the nearest ink.
 *
 * Two-pass chamfer with unit and diagonal weights. This is what makes the score
 * continuous: a stroke one cell off still has a small distance, where a binary
 * hit test would call it a total miss. Thin outlines make that difference
 * decisive — a box written slightly smaller lies entirely inside the target's
 * outline and overlaps none of it.
 */
export function distanceField(mask: InkMask): Float32Array {
  const size = mask.size;
  const diagonal = Math.SQRT2;
  const field = new Float32Array(size * size).fill(Infinity);

  for (let index = 0; index < mask.data.length; index += 1) {
    if (mask.data[index]) field[index] = 0;
  }

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const index = y * size + x;
      let best = field[index]!;
      if (x > 0) best = Math.min(best, field[index - 1]! + 1);
      if (y > 0) best = Math.min(best, field[index - size]! + 1);
      if (x > 0 && y > 0) best = Math.min(best, field[index - size - 1]! + diagonal);
      if (x < size - 1 && y > 0) best = Math.min(best, field[index - size + 1]! + diagonal);
      field[index] = best;
    }
  }
  for (let y = size - 1; y >= 0; y -= 1) {
    for (let x = size - 1; x >= 0; x -= 1) {
      const index = y * size + x;
      let best = field[index]!;
      if (x < size - 1) best = Math.min(best, field[index + 1]! + 1);
      if (y < size - 1) best = Math.min(best, field[index + size]! + 1);
      if (x < size - 1 && y < size - 1) best = Math.min(best, field[index + size + 1]! + diagonal);
      if (x > 0 && y < size - 1) best = Math.min(best, field[index + size - 1]! + diagonal);
      field[index] = best;
    }
  }
  return field;
}

/**
 * Distance from each ink cell of `from` to the nearest ink of `to`: the mean,
 * and a high percentile.
 *
 * The mean alone forgives a systematically wrong shape — a circle scores well
 * against a four-sided outline because most of it is only a little off. The
 * percentile is where that shows up: part of the character is consistently far
 * from anything written.
 */
export function distanceStats(from: InkMask, to: InkMask): { mean: number; far: number } {
  const field = distanceField(to);
  const distances: number[] = [];
  for (let index = 0; index < from.data.length; index += 1) {
    if (from.data[index]) distances.push(field[index]!);
  }
  if (distances.length === 0) return { mean: Infinity, far: Infinity };
  distances.sort((a, b) => a - b);
  const mean = distances.reduce((sum, value) => sum + value, 0) / distances.length;
  const far = distances[Math.min(distances.length - 1, Math.floor(distances.length * 0.9))]!;
  return { mean, far };
}

/**
 * Mean distance from the character's ink to the writing, and back again, in
 * cells. The first is "did they write the character", the second is "did they
 * write anything else".
 */
export interface ChamferError {
  /** Mean distance from the character's ink to the writing. */
  missing: number;
  /** Mean distance from the writing's ink to the character. */
  extra: number;
  /** Ninth-decile distance from the character's ink to the writing. */
  far: number;
}

/**
 * How far off a stroke may be before it counts as absent, in cells.
 *
 * A pen has width and a hand wobbles, and a stroke sampled as a one-cell
 * polyline is thinner than any real brush. Measured on a real attempt at 人: the
 * same shape scored 1.21 with no tolerance (rejected) and 0.48 with one cell
 * (accepted), while a circle drawn for a square stayed rejected at 0.89. One
 * cell is 3% of the character box.
 *
 * Applied to the character-to-writing terms only. Ink that lands nowhere near
 * the character is genuinely extra ink, whatever the brush width, so `extra`
 * takes no tolerance.
 */
export const STROKE_TOLERANCE = 1;

export function chamferError(target: InkMask, drawn: InkMask): ChamferError {
  if (countInk(target) === 0 || countInk(drawn) === 0) {
    return { missing: Infinity, extra: Infinity, far: Infinity };
  }
  const forward = distanceStats(target, drawn);
  const backward = distanceStats(drawn, target);
  return {
    missing: Math.max(0, forward.mean - STROKE_TOLERANCE),
    extra: backward.mean,
    far: Math.max(0, forward.far - STROKE_TOLERANCE),
  };
}

/** Centre of mass of the ink, or `null` when there is none. */
export function inkCentroid(mask: InkMask): { x: number; y: number } | null {
  let total = 0;
  let sumX = 0;
  let sumY = 0;
  for (let y = 0; y < mask.size; y += 1) {
    for (let x = 0; x < mask.size; x += 1) {
      if (!inkAt(mask, x, y)) continue;
      total += 1;
      sumX += x;
      sumY += y;
    }
  }
  return total === 0 ? null : { x: sumX / total, y: sumY / total };
}

/**
 * Move the ink by `dx`, `dy`, dropping anything that leaves the grid.
 *
 * The source is read at `x - dx`, so a positive `dx` moves ink to the right —
 * the direction the name implies.
 */
export function shiftMask(mask: InkMask, dx: number, dy: number): InkMask {
  const out = emptyMask(mask.size);
  for (let y = 0; y < mask.size; y += 1) {
    for (let x = 0; x < mask.size; x += 1) {
      if (inkAt(mask, x - dx, y - dy)) out.data[y * mask.size + x] = 1;
    }
  }
  return out;
}

/**
 * Move the writing so its centre of mass matches the character's.
 *
 * Position on the page is not a writing error, and aligning first means the
 * distance below measures form rather than where the learner put their hand.
 */
export function alignCentroid(target: InkMask, drawn: InkMask): InkMask {
  const targetCentre = inkCentroid(target);
  const drawnCentre = inkCentroid(drawn);
  if (!targetCentre || !drawnCentre) return drawn;
  return shiftMask(
    drawn,
    Math.round(targetCentre.x - drawnCentre.x),
    Math.round(targetCentre.y - drawnCentre.y),
  );
}

/**
 * Scale a mask about its own centre of mass.
 *
 * Scaling about the grid centre would push a small character written in the
 * corner of the box past the edge of the grid, where the ink is then clipped and
 * the score collapses. Growing it in place avoids that.
 *
 * Nearest-neighbour, because the mask is already the resolution of the
 * comparison; any smoother interpolation would invent ink that was not written.
 */
export function scaleMask(mask: InkMask, factor: number, size = mask.size): InkMask {
  const out = emptyMask(size);
  if (factor <= 0) return out;
  const centroid = inkCentroid(mask);
  const centreX = centroid ? centroid.x : (size - 1) / 2;
  const centreY = centroid ? centroid.y : (size - 1) / 2;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const sourceX = Math.round(centreX + (x - centreX) / factor);
      const sourceY = Math.round(centreY + (y - centreY) / factor);
      if (inkAt(mask, sourceX, sourceY)) out.data[y * size + x] = 1;
    }
  }
  return out;
}

/** Scale factors tried when lining the writing up with the character. */
export const ALIGN_SCALES = [0.8, 0.9, 1, 1.15, 1.3] as const;

/** Offsets, in cells, tried after centring, because stray ink drags a centroid. */
export const ALIGN_OFFSET = 2;

/**
 * Best alignment of the writing against the character, by chamfer error.
 *
 * Sizes and positions are forgiven over a small range, because where on the page
 * and how large a learner writes are not the skill being measured. The search is
 * bounded on purpose: past about 30% the shape itself is different.
 */
/**
 * Combine the three terms into one number, in cells.
 *
 * Balanced on purpose. Missing form and stray ink weigh the same, because both
 * mean the character is not there; the far percentile is a tie-breaker for a
 * shape that is wrong everywhere by a little.
 */
export function writingDistance(error: { missing: number; extra: number; far: number }): number {
  if (!Number.isFinite(error.missing) || !Number.isFinite(error.extra) || !Number.isFinite(error.far)) {
    return Infinity;
  }
  return 0.4 * error.missing + 0.4 * error.extra + 0.2 * error.far;
}

export function bestChamferError(
  target: InkMask,
  drawn: InkMask,
): ChamferError & { scale: number } {
  let best: ChamferError & { total: number; scale: number } = {
    missing: Infinity,
    extra: Infinity,
    far: Infinity,
    total: Infinity,
    scale: 1,
  };
  for (const scale of ALIGN_SCALES) {
    const scaled = scale === 1 ? drawn : scaleMask(drawn, scale, target.size);
    const centred = alignCentroid(target, scaled);
    for (let dy = -ALIGN_OFFSET; dy <= ALIGN_OFFSET; dy += 1) {
      for (let dx = -ALIGN_OFFSET; dx <= ALIGN_OFFSET; dx += 1) {
        const error = chamferError(target, dx === 0 && dy === 0 ? centred : shiftMask(centred, dx, dy));
        const total = writingDistance(error);
        if (total < best.total) best = { ...error, total, scale };
      }
    }
  }
  return { missing: best.missing, extra: best.extra, far: best.far, scale: best.scale };
}
