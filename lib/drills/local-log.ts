/**
 * Local practice log.
 *
 * Drills are account-free, so their evidence lives in this browser. The log is
 * deliberately small and boring: one row per answered item, capped, validated
 * on read. Its only consumer is the planner, which needs to know which tones
 * the learner keeps missing.
 */

export const PRACTICE_LOG_KEY = "dao.practice.v1";
const MAX_ENTRIES = 500;
/** A tone needs this much evidence before it can be called a weakness. */
export const MIN_TONE_ATTEMPTS = 4;
/** Below this miss rate, a tone is noise, not a weakness. */
export const WEAK_TONE_MISS_RATE = 0.25;

export type PracticeKind =
  | "tone"
  | "listening"
  | "grammar"
  | "review"
  | "speaking"
  | "dictation"
  | "script"
  | "vocab"
  | "reading";

export type ExerciseMode = "cloze" | "order" | "translate";

/**
 * Where a listening clip came from.
 *
 * `recorded` is the course's rendered dialogue; `synth` is the browser's own
 * speech synthesis, which is a fallback rather than the product. The two are
 * kept apart because they are different tests — see `audio` on the attempt.
 */
export type AudioSource = "recorded" | "synth";

export interface PracticeAttempt {
  /** ISO timestamp. */
  at: string;
  kind: PracticeKind;
  band: number;
  correct: boolean;
  /** For tone drills: the tone pattern the prompt asked for. */
  tones?: number[];
  /**
   * For grammar drills: the point the exercise came from. Milestone evidence
   * needs to know *which* structure was tested — "70% in grammar" says nothing
   * about 了/过/着, and asking a learner to repair a point they have never
   * missed is how a planner loses their trust.
   */
  point?: string;
  /** For grammar drills: the exercise, so repeats can be told from new items. */
  exerciseId?: string;
  mode?: ExerciseMode;
  /**
   * For dictation: characters in the line, and how many were written correctly.
   * A milestone about typing 150 characters needs character counts, not a
   * boolean: three perfect short lines and one failed long line are different
   * things and one bit cannot hold that.
   */
  characters?: number;
  charactersCorrect?: number;
  /**
   * For vocabulary: the word's position in the frequency order.
   *
   * The estimator turns answers into an estimate of how many words are known,
   * which it cannot do from a boolean and a band: band 4 is 994 words wide, and
   * "right" without a rank cannot be scaled across it.
   */
  rank?: number;
  /**
   * For listening: whether the clip was the course's recorded voice or the
   * browser's synthesiser.
   *
   * These are not the same test. A recorded line is the audio the course has
   * authored; a synthesised one is whatever Mandarin voice the operating system
   * happens to ship, and its accuracy differs by machine. Mixing them silently
   * would make a pass depend on which laptop the learner sat at.
   */
  audio?: AudioSource;
  /**
   * For timed reading: the length of the passage and how long it took.
   *
   * `reading.sentences` is two claims at once — 300 characters *in four minutes*
   * at 90% comprehension — so a correct answer with no clock says only half of
   * it. `characters` is not reused for this: there it means characters written
   * in a dictation, and a reader who took six minutes would look like a fast
   * typist.
   */
  passageChars?: number;
  elapsedMs?: number;
  /**
   * For tone trials: the voice that spoke the clip (a talker id).
   *
   * `sound.tones-talkers` requires six unfamiliar voices, so a pass on one voice
   * over and over is not the same claim. Without the id the log can report 24
   * trials and leave the number of voices asserted rather than counted.
   */
  talker?: string;
  /**
   * For syllable counting: the true count and what was typed.
   *
   * `sound.fast-speech` passes on the *summed* error across six segments, so a
   * boolean per segment cannot carry the verdict — six segments each 15% out is
   * a different sitting from one 90% out and five exact, and the sum is the only
   * thing that tells them apart. `correct` is still written, meaning "this
   * segment was within 10%", because the per-segment view is worth having; the
   * milestone rule reads the counts.
   */
  syllables?: number;
  syllablesCounted?: number;
}

function isKind(value: unknown): value is PracticeKind {
  return (
    value === "tone" ||
    value === "listening" ||
    value === "grammar" ||
    value === "review" ||
    value === "speaking" ||
    value === "dictation" ||
    value === "script" ||
    value === "vocab" ||
    value === "reading"
  );
}

function isBand(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 7;
}

function isMode(value: unknown): value is ExerciseMode {
  return value === "cloze" || value === "order" || value === "translate";
}

function isAudioSource(value: unknown): value is AudioSource {
  return value === "recorded" || value === "synth";
}

/** Ids and point ids are short and printable; anything else is dropped. */
/**
 * Whether an id survives the round trip through storage. Exported because a drill
 * that invents an id containing, say, `#` has it silently dropped on the way in and
 * then measures nothing — a mistake that looks like a working drill and an empty
 * evidence file.
 */
export function isStorableId(value: string): boolean {
  return value.length > 0 && value.length <= 48 && /^[\p{L}\p{N}.:_-]+$/u.test(value);
}

function shortId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  // `\p{L}` rather than `\w` so a hanzi can be an exercise id: the character
  // drills key every answer by the character itself, which is what makes
  // "distinct characters tested" countable without a second table.
  return isStorableId(value) ? value : null;
}

/** A small non-negative integer, or null when the value is not one. */
function wholeCount(value: unknown, min: number, max: number): number | null {
  if (typeof value !== "number" || !Number.isInteger(value)) return null;
  if (value < min || value > max) return null;
  return value;
}

/**
 * Validate one row, exactly as this browser stores it.
 *
 * Exported because the server needs the same rule: `POST /api/sync` accepts the
 * practice log, and a second validator written there would drift from this one
 * the first time a drill added a field. A row the browser would drop on read
 * must not be accepted on write, or the log would look synced and lose the row
 * the next time the page loaded.
 */
export function parsePracticeAttempt(value: unknown): PracticeAttempt | null {
  return parseAttempt(value);
}

function parseAttempt(value: unknown): PracticeAttempt | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  if (!isKind(record.kind)) return null;
  if (!isBand(record.band)) return null;
  if (typeof record.correct !== "boolean") return null;
  if (typeof record.at !== "string" || Number.isNaN(Date.parse(record.at))) return null;

  const attempt: PracticeAttempt = {
    at: record.at,
    kind: record.kind,
    band: record.band,
    correct: record.correct,
  };

  if (Array.isArray(record.tones)) {
    const tones = record.tones.filter(
      (tone): tone is number =>
        typeof tone === "number" && Number.isInteger(tone) && tone >= 1 && tone <= 4,
    );
    if (tones.length > 0) attempt.tones = tones.slice(0, 4);
  }

  const point = shortId(record.point);
  if (point) attempt.point = point;
  const exerciseId = shortId(record.exerciseId);
  if (exerciseId) attempt.exerciseId = exerciseId;
  if (isMode(record.mode)) attempt.mode = record.mode;
  if (isAudioSource(record.audio)) attempt.audio = record.audio;
  if (typeof record.talker === "string" && record.talker.length > 0 && record.talker.length <= 40) {
    attempt.talker = record.talker;
  }

  const characters = wholeCount(record.characters, 1, 200);
  const charactersCorrect = wholeCount(record.charactersCorrect, 0, 200);
  if (characters !== null && charactersCorrect !== null && charactersCorrect <= characters) {
    attempt.characters = characters;
    attempt.charactersCorrect = charactersCorrect;
  }

  const syllables = wholeCount(record.syllables, 1, 200);
  const syllablesCounted = wholeCount(record.syllablesCounted, 0, 200);
  if (syllables !== null && syllablesCounted !== null) {
    attempt.syllables = syllables;
    attempt.syllablesCounted = syllablesCounted;
  }

  const rank = wholeCount(record.rank, 1, 40_000);
  if (rank !== null) attempt.rank = rank;

  // A passage can be longer than the 200-character cap on a dictation, and a
  // sitting can take longer than a minute, so both get their own bounds.
  const passageChars = wholeCount(record.passageChars, 1, 5_000);
  const elapsedMs = wholeCount(record.elapsedMs, 0, 3_600_000);
  if (passageChars !== null) attempt.passageChars = passageChars;
  if (elapsedMs !== null) attempt.elapsedMs = elapsedMs;

  return attempt;
}

function storageOf(explicit?: Storage): Storage | null {
  if (explicit) return explicit;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Parse a raw log, dropping anything malformed. Never throws. */
export function parsePracticeLog(raw: string | null): PracticeAttempt[] {
  if (!raw) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(value)) return [];
  return value.map(parseAttempt).filter((attempt): attempt is PracticeAttempt => attempt !== null);
}

export function readPracticeLog(storage?: Storage): PracticeAttempt[] {
  const store = storageOf(storage);
  if (!store) return [];
  try {
    return parsePracticeLog(store.getItem(PRACTICE_LOG_KEY));
  } catch {
    return [];
  }
}

/** Append one attempt, keeping the newest `MAX_ENTRIES`. */
/**
 * Say so when a field is dropped instead of dropping it quietly.
 *
 * `parseAttempt` is deliberately forgiving: a drill in development should not be
 * able to break the log. But a dropped `exerciseId` means the evidence rules can
 * never see the row, so the drill reads as broken in the worst way — fifty answers,
 * no measurement, no error. A console warning in development turns that into a
 * line of red text at the moment it happens.
 */
function warnDroppedFields(attempt: PracticeAttempt, clean: PracticeAttempt): void {
  if (process.env.NODE_ENV === "production") return;
  for (const field of ["point", "exerciseId"] as const) {
    const raw = attempt[field];
    if (typeof raw === "string" && raw.length > 0 && clean[field] === undefined) {
      console.warn(
        `[practice log] dropped ${field} ${JSON.stringify(raw)} — ids may only contain letters, digits, '.', ':', '_' or '-', up to 48 characters`,
      );
    }
  }
}

export function recordPracticeAttempt(
  attempt: PracticeAttempt,
  storage?: Storage,
): PracticeAttempt[] {
  const store = storageOf(storage);
  const clean = parseAttempt(attempt);
  if (!store || !clean) return readPracticeLog(storage);
  warnDroppedFields(attempt, clean);
  const next = [...readPracticeLog(storage), clean].slice(-MAX_ENTRIES);
  try {
    store.setItem(PRACTICE_LOG_KEY, JSON.stringify(next));
  } catch {
    // A blocked or full quota must not break a drill.
  }
  return next;
}

export function clearPracticeLog(storage?: Storage): void {
  const store = storageOf(storage);
  if (!store) return;
  try {
    store.removeItem(PRACTICE_LOG_KEY);
  } catch {
    // Ignore.
  }
}

export interface ToneAccuracy {
  tone: number;
  attempts: number;
  correct: number;
  missRate: number;
}

/** Per-tone accuracy over every syllable in the log's tone drills. */
export function toneAccuracy(log: ReadonlyArray<PracticeAttempt>): ToneAccuracy[] {
  const rows = new Map<number, { attempts: number; correct: number }>();

  for (const attempt of log) {
    if (attempt.kind !== "tone") continue;
    for (const tone of attempt.tones ?? []) {
      const row = rows.get(tone) ?? { attempts: 0, correct: 0 };
      row.attempts += 1;
      if (attempt.correct) row.correct += 1;
      rows.set(tone, row);
    }
  }

  return [...rows.entries()]
    .map(([tone, row]) => ({
      tone,
      attempts: row.attempts,
      correct: row.correct,
      missRate: row.attempts > 0 ? 1 - row.correct / row.attempts : 0,
    }))
    .sort((a, b) => b.missRate - a.missRate || a.tone - b.tone);
}

/**
 * Tones worth repairing today, strongest first. Requires real evidence: a
 * single miss is not a weakness, and a tone the learner has never drilled is
 * not a weakness either.
 */
export function weakTones(
  log: ReadonlyArray<PracticeAttempt>,
  limit = 2,
): Array<1 | 2 | 3 | 4> {
  return toneAccuracy(log)
    .filter((row) => row.attempts >= MIN_TONE_ATTEMPTS && row.missRate >= WEAK_TONE_MISS_RATE)
    .filter((row): row is ToneAccuracy & { tone: 1 | 2 | 3 | 4 } => row.tone >= 1 && row.tone <= 4)
    .slice(0, Math.max(0, limit))
    .map((row) => row.tone);
}

/**
 * Accuracy per grammar point, over distinct exercises.
 *
 * Distinct items matter more than raw attempts: answering the same cloze five
 * times says nothing about the structure, and a milestone that counts repeats
 * can be cleared by grinding one sentence.
 */
export interface PointAccuracy {
  point: string;
  /** Distinct exercises answered. */
  items: number;
  correct: number;
  /** Of the *last* answer for each exercise, so a retry can fix a miss. */
  rate: number;
}

export function pointAccuracy(log: ReadonlyArray<PracticeAttempt>): PointAccuracy[] {
  const byPoint = new Map<string, Map<string, boolean>>();

  for (const attempt of log) {
    if (attempt.kind !== "grammar" || !attempt.point) continue;
    // Exercises without an id are counted under their timestamp: they are
    // real answers, just not retryable ones.
    const itemId = attempt.exerciseId ?? `anon:${attempt.at}`;
    const items = byPoint.get(attempt.point) ?? new Map<string, boolean>();
    items.set(itemId, attempt.correct);
    byPoint.set(attempt.point, items);
  }

  return [...byPoint.entries()]
    .map(([point, items]) => {
      const answers = [...items.values()];
      const correct = answers.filter(Boolean).length;
      return {
        point,
        items: answers.length,
        correct,
        rate: answers.length > 0 ? correct / answers.length : 0,
      };
    })
    .sort((a, b) => b.items - a.items || a.point.localeCompare(b.point));
}

// ---------------------------------------------------------------------------
// Character recognition
// ---------------------------------------------------------------------------

/**
 * The three points the character drills record against.
 *
 * Keyed by the character itself (`exerciseId`), which is what makes "how many
 * distinct characters have you read" a count rather than a claim.
 */
export const CHAR_READ_POINT = "char.read";
export const CHAR_DECOMPOSE_POINT = "char.decompose";
/** The sound half of a decomposition. No milestone reads it yet; it is the diagnosis. */
export const CHAR_PHONETIC_POINT = "char.phonetic";

/**
 * script.char-100 asks for 100 characters at 90% with the right pinyin *and* a
 * usable gloss. Those are the milestone's numbers, not ours.
 */
export const CHAR_READ_ITEMS = 100;
export const CHAR_READ_PASS = 0.9;
/** script.char-600 asks for 20 characters, 18 of them with the radical named. */
export const CHAR_DECOMPOSE_ITEMS = 20;
export const CHAR_DECOMPOSE_PASS = 0.9;

export interface ItemProgress {
  /** Distinct items answered. */
  items: number;
  correct: number;
  rate: number;
  /** Distinct items still needed before the milestone can be judged. */
  missing: number;
}

/**
 * Progress at one point, over distinct items, for any drill kind.
 *
 * Distinctness is what stops a milestone being cleared by repetition: the same
 * line answered five times says nothing, and the newest answer replaces the
 * older one so learning between sessions counts while grinding does not.
 */
export function distinctProgress(
  log: ReadonlyArray<PracticeAttempt>,
  kind: PracticeKind,
  point: string,
  required: number,
): ItemProgress {
  const answers = new Map<string, boolean>();
  for (const attempt of log) {
    if (attempt.kind !== kind || attempt.point !== point) continue;
    if (!attempt.exerciseId) continue;
    answers.set(attempt.exerciseId, attempt.correct);
  }
  const correct = [...answers.values()].filter(Boolean).length;
  const items = answers.size;
  return {
    items,
    correct,
    rate: items > 0 ? correct / items : 0,
    missing: Math.max(0, required - items),
  };
}

export interface ScriptProgress {
  /** Distinct characters answered. Repeats collapse; the latest answer wins. */
  characters: number;
  correct: number;
  rate: number;
  /** Distinct characters still needed before the milestone can be judged. */
  missing: number;
}

/**
 * Progress at one character point, over distinct characters.
 *
 * The newest answer for a character replaces the older one, for the same reason
 * grammar does it: learning the character between sessions is the thing the
 * milestone is about, and an old miss should not be a permanent stain. Within a
 * session the drill does not re-record an item, so this is not a retry loophole.
 */
export function scriptProgress(
  log: ReadonlyArray<PracticeAttempt>,
  point: string,
  required: number,
): ScriptProgress {
  const progress = distinctProgress(log, "script", point, required);
  return {
    characters: progress.items,
    correct: progress.correct,
    rate: progress.rate,
    missing: progress.missing,
  };
}

// ---------------------------------------------------------------------------
// Vocabulary size
// ---------------------------------------------------------------------------

/**
 * The lexicon thresholds the order can speak to.
 *
 * All five, as of the subtitle-derived order: it places 22,000 words, so a
 * 20,000-word test has four slices of headroom rather than two empty ones. The
 * level was left out while the order stopped at 10,068, because sampling past
 * the end of a list is arithmetic on a guess.
 */
export const VOCAB_LEVELS = [500, 1500, 4000, 9000, 20000] as const;
export type VocabLevel = (typeof VOCAB_LEVELS)[number];

/** Five equal slices of the level's rank range. */
export const VOCAB_SLICES = 5;
/** Distinct words needed at a level before the estimate means anything. */
export const VOCAB_MIN_ITEMS = 40;
/** Items per slice per set, matching `generateVocab`. */
export const VOCAB_ITEMS_PER_SLICE = 4;
/**
 * Four options, one right. A learner who knows nothing still scores 25%, so the
 * rate that enters the estimate is corrected for it: knowing 90% of the first
 * 500 has to mean 90%, not "90% of a test a quarter of which guesses land".
 */
export const VOCAB_GUESS_FLOOR = 0.25;
/** lexicon.500 asks for 90% recognised in reading; below 75% is a fail, not noise. */
export const VOCAB_PASS = 0.9;
export const VOCAB_FAIL = 0.75;

export function isVocabLevel(value: number): value is VocabLevel {
  return (VOCAB_LEVELS as readonly number[]).includes(value);
}

export function safeVocabLevel(value: number): VocabLevel {
  return isVocabLevel(value) ? value : 1500;
}

/**
 * The point id an attempt is filed under.
 *
 * Versioned because the order changed: ranks from the syllabus list and ranks
 * from the subtitle corpus are different rulers, and an estimate that mixed them
 * would slice answers taken from one scale as if they came from the other. Old
 * attempts stay in the log; they simply stop counting.
 */
export function vocabPoint(level: number): string {
  return `vocab.v2.${safeVocabLevel(level)}`;
}

/** The rank ranges of one level: five equal slices from 1 to the threshold. */
export function vocabSlices(level: number): Array<{ from: number; to: number }> {
  return vocabSlicesFor(safeVocabLevel(level));
}

/**
 * The same five slices for any top rank, unclamped.
 *
 * Needed to ask whether a level could be tested at all: `vocabSlices` clamps an
 * unaccepted level to 1,500, and a feasibility check that silently measures a
 * different range than the one it was asked about is worse than no check.
 */
export function vocabSlicesFor(top: number): Array<{ from: number; to: number }> {
  const width = Math.floor(top / VOCAB_SLICES);
  return Array.from({ length: VOCAB_SLICES }, (_, index) => ({
    from: index * width + 1,
    to: index === VOCAB_SLICES - 1 ? top : (index + 1) * width,
  }));
}

export interface VocabSliceEstimate {
  from: number;
  to: number;
  /** Words in the slice, by rank, whether tested or not. */
  size: number;
  /** Distinct words answered from this slice. */
  items: number;
  correct: number;
  /** Guessing-corrected recognition rate for the slice. */
  rate: number;
}

export interface VocabEstimate {
  level: VocabLevel;
  slices: VocabSliceEstimate[];
  /** Distinct words answered across the level. */
  items: number;
  correct: number;
  /** Raw proportion right, before correcting for guessing. */
  raw: number;
  /** Guessing-corrected proportion known. This is what the milestone reads. */
  rate: number;
  /** Estimated words recognised within the first `level`, and its 95% bounds. */
  known: number;
  low: number;
  high: number;
  /**
   * Half the 95% interval, in words. Stated separately because it is the number
   * a reader needs and the one a range string hides: ±3,200 on a 20,000-word
   * level is a very different claim from ±100.
   */
  halfWidth: number;
  /** Distinct words still needed before any judgment is made. */
  missing: number;
  /** Every slice has evidence and the item floor is met. */
  judged: boolean;
}

/**
 * Estimate the words known in the first `level` ranks.
 *
 * Per slice: the corrected rate times the slice's size. The interval is the sum
 * of the slices' binomial variances, because they are independent samples — and
 * it is wide, because forty items is a small test. The number is reported with
 * its interval rather than as a fact, and only `lexicon.500` is decided by a
 * point estimate, since that is the one milestone whose own bar is a percentage.
 */
export function vocabEstimate(
  log: ReadonlyArray<PracticeAttempt>,
  level: number,
): VocabEstimate {
  const safe = safeVocabLevel(level);
  const ranges = vocabSlices(safe);

  // Collapse repeats to the latest answer per word, as the character drills do.
  const answers = new Map<string, { correct: boolean; rank: number }>();
  for (const attempt of log) {
    if (attempt.kind !== "vocab" || attempt.point !== vocabPoint(safe)) continue;
    if (!attempt.exerciseId || typeof attempt.rank !== "number") continue;
    answers.set(attempt.exerciseId, { correct: attempt.correct, rank: attempt.rank });
  }

  const slices: VocabSliceEstimate[] = ranges.map((range) => {
    let items = 0;
    let correct = 0;
    for (const answer of answers.values()) {
      if (answer.rank < range.from || answer.rank > range.to) continue;
      items += 1;
      if (answer.correct) correct += 1;
    }
    const raw = items > 0 ? correct / items : 0;
    const rate = items > 0 ? Math.max(0, (raw - VOCAB_GUESS_FLOOR) / (1 - VOCAB_GUESS_FLOOR)) : 0;
    return {
      ...range,
      size: range.to - range.from + 1,
      items,
      correct,
      rate,
    };
  });

  let items = 0;
  let correct = 0;
  let known = 0;
  let variance = 0;
  for (const slice of slices) {
    items += slice.items;
    correct += slice.correct;
    known += slice.rate * slice.size;
    if (slice.items === 0) continue;
    // Agresti–Coull rather than the raw proportion: at eight out of eight the
    // binomial variance is zero, and a zero-width interval would turn "I knew
    // every word you showed me" into "I know every word in the slice". Adding
    // half a guess and half a miss brings it back to an honest width without
    // the pessimism of a Wilson bound on an eight-item sample.
    const adjustedItems = slice.items + Z_SQUARED;
    const adjusted = (slice.correct + Z_SQUARED / 2) / adjustedItems;
    // The proportion the interval is built for is the *raw* one, but the number
    // reported is the guessing-corrected rate, which is raw scaled by
    // 1 / (1 - floor). Variance scales with the square of that factor, so using
    // the raw variance here understated the interval by a third — the tool
    // claimed more precision than forty four-option items can buy.
    variance +=
      ((slice.size * slice.size * adjusted * (1 - adjusted)) / adjustedItems) /
      (CORRECTION * CORRECTION);
  }

  const margin = Z * Math.sqrt(variance);
  // Clamping the bounds can make the interval narrower than twice the margin at
  // the edges; the width reported is the one the learner can actually see.
  const raw = items > 0 ? correct / items : 0;
  const rate = corrected(raw);
  const point = Math.min(known, safe);

  return {
    level: safe,
    slices,
    items,
    correct,
    raw,
    rate,
    known: point,
    low: Math.max(0, Math.min(point - margin, point)),
    high: Math.max(0, Math.min(point + margin, safe)),
    halfWidth: (Math.max(0, Math.min(point + margin, safe)) - Math.max(0, Math.min(point - margin, point))) / 2,
    missing: Math.max(0, VOCAB_MIN_ITEMS - items),
    judged: items >= VOCAB_MIN_ITEMS && slices.every((slice) => slice.items > 0),
  };
}

const Z = 1.96;
const Z_SQUARED = Z * Z;

/**
 * How many items at a level would bring the 95% half-width down to a target.
 *
 * The interval on a vocabulary size is the number most likely to be read as
 * precision it does not have — forty items on a 20,000-word level is ±3,200
 * words. Rather than hide that, the drill states it and says how much more work
 * would narrow it. The arithmetic is the binomial one, divided by the guessing
 * correction squared for the same reason the interval is: the reported rate is
 * the corrected one.
 *
 * Returns null when the target is unreachable (a half-width of zero) and 0 when
 * the current sample already beats it.
 */
export function vocabItemsForHalfWidth(
  level: number,
  rate: number,
  targetHalfWidth: number,
): number | null {
  const safeLevel = Math.max(1, level);
  const p = Math.max(0.0001, Math.min(0.9999, rate));
  const target = targetHalfWidth / safeLevel;
  if (!(target > 0)) return null;
  // A half-width of half the level is the widest an interval can be, so any
  // target at or beyond it needs no work at all.
  if (targetHalfWidth >= safeLevel / 2) return 0;
  const needed = ((Z * Z * p * (1 - p)) / (target * target)) / (CORRECTION * CORRECTION);
  if (!Number.isFinite(needed)) return null;
  return Math.max(0, Math.ceil(needed));
}

/**
 * The share of a score that is not given away by four options.
 *
 * Also the scale factor between the raw proportion and the corrected one, which
 * is why the interval divides by its square: a rate derived from raw/(1-floor)
 * has variance raw's variance divided by (1-floor)².
 */
const CORRECTION = 1 - VOCAB_GUESS_FLOOR;

/** Remove the share of a score that four options give away for free. */
function corrected(proportion: number): number {
  return Math.max(0, Math.min(1, (proportion - VOCAB_GUESS_FLOOR) / CORRECTION));
}
