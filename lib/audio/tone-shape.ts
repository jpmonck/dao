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
 * voices against 1 of 6 for the plain list, which is why the generator renders
 * candidates and keeps the best-measuring take rather than asserting that one
 * carrier is right. After carrier selection, register relabelling and the
 * octave-tracker repair, the corpus reads 75% level, 87% rise, 77% usable third
 * tone, 82% fall — 79.9% overall, against 57% as shipped.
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
 * That is why `applyRegister` exists: given a take, it relabels a level that sits
 * at least 4 semitones below the take's highest clip as `low`, and `matchesTone`
 * accepts `low` for the third tone. Measured across 6,048 clips, 30% of third
 * tones are low levels; counting them takes third-tone usability from 62% to 77%.
 *
 * The pass is honest in both directions, which is why the first tone reads 75%
 * rather than 82%: a first tone that sits low in its own take is relabelled too,
 * and a low first tone is the very thing that sounds like a third tone.
 */

export type ToneShape = "level" | "low" | "rise" | "dip" | "fall" | "unclear";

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
  /**
   * Median voiced pitch of the clip, in Hz. Zero when nothing was voiced.
   *
   * Carried so register can be judged at the take level, where a reference
   * exists: one clip on its own cannot say whether a level sits high or low.
   */
  medianHz: number;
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
export function classifySemitones(semitones: number[], medianHz = 0): ShapeReading {
  const clean = smoothContour(semitones);
  const frames = clean.length;
  if (frames < MIN_FRAMES) {
    return { shape: "unclear", rise: 0, span: 0, frames, dipDepth: 0, medianHz };
  }

  const trim = Math.max(1, Math.round(frames * EDGE_TRIM));
  const body = clean.slice(trim, frames - trim);
  if (body.length < 4) {
    return { shape: "unclear", rise: 0, span: 0, frames, dipDepth: 0, medianHz };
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
    medianHz,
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
  // A third tone has two legitimate realisations: the full dipping 214 in
  // isolation, and the low level a non-final third tone actually is. Both are
  // accepted; a falling or level-in-register contour still is not, because that
  // is what makes 马 sound like 骂.
  if (tone === 3) return reading.shape === "dip" || reading.shape === "low";
  return reading.shape === expectedShape(tone);
}

/** Whether a recorded shape string satisfies `tone`, for readers that store shapes. */
export function shapeMatchesTone(tone: number, shape: string): boolean {
  if (tone === 3) return shape === "dip" || shape === "low";
  return shape === expectedShape(tone);
}

/**
 * Relabel a take's level clips using the take's own pitch range.
 *
 * A level contour says nothing about height, and height is half of what a learner
 * hears: a first tone is a *high* level, a non-final third tone is a *low* level.
 * Judged on shape alone both read `level`, so every half-third tone in the corpus
 * counted as a miss — measured on 包, Xiaoxiao sings her third tone as a level
 * 9.2 semitones below her first, which is correct Chinese and a false negative.
 *
 * The reference is the highest clip of the same take, which is the first tone when
 * the take has one: four tones cut from one utterance share a voice, a level and a
 * room, so their pitch medians are comparable. A level that sits well below that
 * reference becomes `low`.
 */
export function applyRegister(readings: ReadonlyArray<ShapeReading>): ShapeReading[] {
  const voiced = readings.filter((reading) => reading.medianHz > 0);
  if (voiced.length < 2) return [...readings];
  const reference = Math.max(...voiced.map((reading) => reading.medianHz));
  const dropSt = (hz: number) => 12 * Math.log2(reference / hz);
  return readings.map((reading) =>
    reading.shape === "level" && reading.medianHz > 0 && dropSt(reading.medianHz) >= LOW_LEVEL_ST
      ? { ...reading, shape: "low" }
      : reading,
  );
}

/** How far below the take's highest tone a level must sit to be a low tone. */
export const LOW_LEVEL_ST = 4;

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
