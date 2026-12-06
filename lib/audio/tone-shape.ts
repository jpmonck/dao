/**
 * Read the pitch shape of a recorded syllable, and judge it against its tone.
 *
 * This answers the question a learner's ear asks: does this clip sound like the
 * tone it is filed under?
 *
 *   tone 1 → level     tone 2 → rising     tone 3 → dipping     tone 4 → falling
 *
 * It is deliberately not `lib/pronunciation/tone-scorer`. That module scores a
 * *learner* against templates, with tolerance for the mess a microphone and an
 * untrained voice produce. Published audio is a different question: a third tone
 * either reaches a low point and comes back, or it does not, and a useful clip
 * has to show it. Reusing the learner scorer here would import its tolerance and
 * bless clips that teach the wrong contour.
 *
 * ## What was measured, and why this exists
 *
 * `妈，麻，马，骂。` cut into four is the corpus as shipped. Across 5,867 clips:
 *
 *   tone 1  68% level     tone 2  83% rise
 *   tone 3  11% dip       tone 4  68% fall
 *
 * A third tone in non-final list position is a half-third tone — it falls to low
 * and never rises — so 48% of the T3 clips measured as *falling*, which makes 马
 * and 骂 sound alike. The drill's biggest confusion was 3→4, and this is why:
 * the audio, not the learner.
 *
 * Lengthening the syllable with a particle (`马啊`) restores the dip in 4 of 6
 * voices against 1 of 6 for the plain list, which is why the generator now
 * renders candidates and keeps the best-measuring take rather than asserting
 * that one carrier is right. Across the re-rendered corpus the third tone went
 * from 11% dip to 40%, and the whole corpus from 57% matching its label to 68%.
 *
 * Both numbers are measured on the encoded bytes a learner hears, never on the
 * in-memory slice before MP3 encoding: frame padding around a 300 ms clip moves
 * the contour enough to flip a verdict, and a generator optimising that reading
 * would be tuning a file nobody plays.
 *
 * ## What this does not measure: register
 *
 * The verdict is a shape, in semitones relative to the clip's own median pitch,
 * so it says nothing about *how high* the syllable sat in the voice. That matters
 * for one case: a third tone realised as a low level — the half-third tone, which
 * is what a non-final third tone actually is — reads as `level` here and counts
 * as a miss, even though it is audibly not a first tone. Measured on 包: Xiaoxiao
 * sings T3 as a level 9.2 st below her T1, and Yunxi 7.7 st below, which is a
 * correct low tone by any ear and a miss by this classifier.
 *
 * Worth knowing when reading the numbers: the corpus's 62% is a *floor* on how
 * many third tones are usable, not a ceiling. Teaching those low levels as first
 * tones would be the error; the drills pair the shape with the syllable's own
 * take, never with a first tone.
 */

export type ToneShape = "level" | "rise" | "dip" | "fall" | "unclear";

export interface ShapeReading {
  shape: ToneShape;
  /**
   * Semitones between the middle of the first third and the middle of the last
   * third of the body.
   *
   * A third of the way in is deliberate: the very first and last frames of a cut
   * are where tracking is worst, and a single bad frame should not decide a
   * verdict. The cost is that this understates the full excursion — a contour
   * rising 5 st end to end reads about 2.6 — so the thresholds below are in
   * these compressed units, not in semitones of a textbook plot.
   */
  rise: number;
  /** Semitones covered from the 15th to the 85th percentile. */
  span: number;
  /** Voiced frames found; a reading on too few is refused. */
  frames: number;
  /** Low point relative to the quieter of the two ends. */
  dipDepth: number;
}

/** Below this there is not enough voiced audio to read a contour from. */
const MIN_FRAMES = 8;
/** Onset and offset are where tracking is least reliable, so they are not read. */
const EDGE_TRIM = 0.12;
/** A third tone must reach at least this far below both ends to count as a dip. */
const DIP_DEPTH_ST = 1.2;
/** Movement under this is a level tone, not a gentle slope. */
const LEVEL_SLOPE_ST = 1.5;
/** A rising or falling contour must move at least this much. */
const MOVE_ST = 1.8;
/** Level and near-level: total excursion must stay inside this. */
const LEVEL_SPAN_ST = 3.5;

function median(xs: number[]): number {
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function quantile(sorted: number[], q: number): number {
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))))];
}

/**
 * Drop one-frame octave errors without flattening a real contour.
 *
 * A width of five frames is about 50 ms at the tracker's hop: wide enough to
 * remove a single bad frame, narrow enough to leave a third tone's turning point
 * where it is.
 */
export function smoothContour(semitones: number[], width = 5): number[] {
  if (width <= 1) return [...semitones];
  const half = Math.floor(width / 2);
  return semitones.map((_, index) => {
    const window = semitones.slice(Math.max(0, index - half), Math.min(semitones.length, index + half + 1));
    return median(window);
  });
}

/**
 * Classify a contour already converted to semitones.
 *
 * Split out from the audio path so the judgement can be tested against synthetic
 * contours: if a textbook level / rise / dip / fall is misread, every number
 * measured on the corpus is wrong, and that is cheaper to check here than by
 * listening to six thousand clips.
 */
export function classifySemitones(semitones: number[]): ShapeReading {
  const clean = smoothContour(semitones);
  const frames = clean.length;
  if (frames < MIN_FRAMES) {
    return { shape: "unclear", rise: 0, span: 0, frames, dipDepth: 0 };
  }

  const trim = Math.max(1, Math.round(frames * EDGE_TRIM));
  const body = clean.slice(trim, frames - trim);
  if (body.length < 4) {
    return { shape: "unclear", rise: 0, span: 0, frames, dipDepth: 0 };
  }

  const third = Math.max(1, Math.floor(body.length / 3));
  const head = median(body.slice(0, third));
  const tail = median(body.slice(-third));
  const sorted = [...body].sort((a, b) => a - b);
  const low = quantile(sorted, 0.15);
  const high = quantile(sorted, 0.85);
  const rise = tail - head;
  const span = high - low;
  const dipDepth = Math.min(head, tail) - low;

  let shape: ToneShape;
  if (dipDepth >= DIP_DEPTH_ST && rise > -LEVEL_SLOPE_ST) {
    shape = "dip";
  } else if (span <= LEVEL_SPAN_ST && Math.abs(rise) <= LEVEL_SLOPE_ST) {
    shape = "level";
  } else if (rise >= MOVE_ST) {
    shape = "rise";
  } else if (rise <= -MOVE_ST) {
    shape = "fall";
  } else {
    shape = "unclear";
  }

  return {
    shape,
    rise: Number(rise.toFixed(2)),
    span: Number(span.toFixed(2)),
    frames,
    dipDepth: Number(dipDepth.toFixed(2)),
  };
}

/** The shape a tone must show if the clip is to teach it honestly. */
export function expectedShape(tone: number): ToneShape {  switch (tone) {
    case 1:
      return "level";
    case 2:
      return "rise";
    case 3:
      return "dip";
    case 4:
      return "fall";
    default:
      return "unclear";
  }
}

export function matchesTone(tone: number, reading: ShapeReading): boolean {
  return reading.shape === expectedShape(tone);
}

/**
 * How many of a quartet's four slices sound like their own tones.
 *
 * Zero to four. Used to choose between carriers: the take that reads correctly
 * on the most tones wins, and a tie keeps the plain list because it preserves
 * the citation order a learner is being taught.
 */
export function quartetScore(slices: ReadonlyArray<{ tone: number; reading: ShapeReading }>): number {
  return slices.reduce((score, slice) => score + (matchesTone(slice.tone, slice.reading) ? 1 : 0), 0);
}
