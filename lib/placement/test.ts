/**
 * HSK placement test: seeded item generation and grading.
 *
 * What this is, and what it is not
 * --------------------------------
 * This is a *fixed, seeded ladder*, not a computer-adaptive test (CAT) and not
 * an IRT model. Nothing here updates a latent ability estimate after each
 * answer. Instead:
 *
 *   1. The item pool is stratified by band. Every band in the ladder
 *      (HSK 1 through `startBand + 2`) gets a quota of items.
 *   2. The ladder walks bands in ascending order but *interleaves* them:
 *      a 20-item test over bands 1-3 runs 1, 2, 3, 1, 2, 3, ... so a strong
 *      learner meets band 3 by the third item instead of sitting through
 *      seven band-1 words first. That is the only sense in which it adapts.
 *   3. The seed decides which words are drawn and how the four options are
 *      ordered. The same seed and the same corpus always produce the same
 *      test, which is why the API can be cached at the edge.
 *
 * Grading is pure and lives on the client (`gradePlacement`), so the API only
 * ships items plus the answer id. The module reads the generated corpus lazily
 * through `process.getBuiltinModule`, the same trick `lib/drills/minimal-pairs`
 * uses, so importing `gradePlacement` from a client component does not pull
 * `node:fs` into the browser bundle.
 */

import type { HskBand, Unit, Word } from "@/content/schema";

// --- public constants ---------------------------------------------------------

/** Default length of a placement test. */
export const PLACEMENT_DEFAULT_ITEMS = 20;
/** API-enforced lower bound. */
export const PLACEMENT_MIN_ITEMS = 5;
/** API-enforced upper bound. */
export const PLACEMENT_MAX_ITEMS = 40;

/**
 * A band is only recommended when the learner answered at least this share of
 * that band's items correctly. 70% is a deliberately conservative bar: with
 * three or four items per band, a lucky 2/3 must not move a learner up.
 */
export const DEMONSTRATED_ACCURACY = 0.7;

/**
 * The ladder stops at the first tested band below this share. A learner who
 * has collapsed at a band must not be placed above it because of one strong
 * band further up.
 */
export const FLOOR_ACCURACY = 0.5;

/**
 * Four options means one correct answer in four by guessing alone. The known
 * word estimate discounts chance before crediting vocabulary, so 50% in band 3
 * is treated as 33% evidence, not as half of the band.
 */
export const GUESSING_FLOOR = 0.25;

// --- thresholds used by the confidence label ----------------------------------

const MIN_CONFIDENCE_ANSWERS = 5;
const MEDIUM_CONFIDENCE_ANSWERS = 8;
const HIGH_CONFIDENCE_ANSWERS = 16;
const MEDIUM_CONFIDENCE_SPREAD = 0.5;
const HIGH_CONFIDENCE_SPREAD = 0.25;

// --- generation constants -----------------------------------------------------

/** Bands sampled above the learner's own guess. */
const LADDER_LOOKAHEAD = 2;
/** Four English gloss options per item. */
const OPTIONS_PER_ITEM = 4;
/** Longer glosses are hard to read in a four-option button at 360px. */
const MAX_GLOSS_LENGTH = 80;
/** The one band above the estimated band that still earns partial credit. */
const CEILING_BAND_CREDIT = 0.25;

/**
 * Mirrors `BAND_SIZES` in `content/schema.ts`. Duplicated here on purpose:
 * `schema.ts` imports zod at module scope, and this module is imported by a
 * client component. Keep the two in sync (the corpus test would catch a drift
 * that changes the word counts materially).
 */
const BAND_WORD_COUNTS: Record<HskBand, number> = {
  1: 300,
  2: 200,
  3: 500,
  4: 1000,
  5: 1600,
  6: 1800,
  7: 5600,
};

const BAND_LABELS: Record<HskBand, string> = {
  1: "HSK 1",
  2: "HSK 2",
  3: "HSK 3",
  4: "HSK 4",
  5: "HSK 5",
  6: "HSK 6",
  7: "HSK 7-9",
};

/** "HSK 1", "HSK 7-9". Local mirror of `BAND_LABELS` for client-safe output. */
export function bandLabel(band: number): string {
  return BAND_LABELS[band as HskBand] ?? `HSK ${band}`;
}

// --- types --------------------------------------------------------------------

export interface PlacementOption {
  /** Opaque per-item id. The gloss is the only visible information. */
  id: string;
  gloss: string;
}

export interface PlacementItem {
  /** Stable within one test; safe as a React key. */
  id: string;
  /** Corpus id of the prompt word, for provenance and tests. */
  wordId: string;
  hanzi: string;
  pinyin: string;
  band: HskBand;
  /** Four options, exactly one of which is `answerId`. */
  options: PlacementOption[];
  /**
   * Grading key. Options carry no `correct` flag; grading compares this id.
   * The API ships it because grading is client-side, but it never marks an
   * option as correct inline.
   */
  answerId: string;
}

/** The unit a learner should start at when placed into a band. */
export interface PlacementStartUnit {
  band: HskBand;
  unitId: string;
  title: string;
}

export interface PlacementTest {
  /** The learner's self-reported best guess. Shapes the ladder ceiling. */
  startBand: HskBand;
  /** Requested item count. The actual test can be shorter if the corpus runs out. */
  maxItems: number;
  /** Normalised 32-bit seed. */
  seed: number;
  /** Bands that actually received at least one item, ascending. */
  bands: HskBand[];
  items: PlacementItem[];
  /** One candidate start unit per band, so grading stays client-side. */
  startUnits: PlacementStartUnit[];
}

export interface PlacementResponse {
  itemId: string;
  optionId: string;
}

/** One graded answer, lower-level input to `buildPlacementResult`. */
export interface PlacementAnswer {
  itemId: string;
  band: HskBand;
  correct: boolean;
}

export interface BandAccuracy {
  band: HskBand;
  /** Items for this band in the test. */
  total: number;
  /** Items the learner actually answered (skips are not counted). */
  answered: number;
  correct: number;
  /** `correct / answered`; 0 when nothing was answered. */
  accuracy: number;
}

export type PlacementConfidence = "low" | "medium" | "high";

export interface PlacementResult {
  answered: number;
  totalItems: number;
  correct: number;
  /** `correct / answered`; 0 with no responses. */
  overallAccuracy: number;
  perBand: BandAccuracy[];
  estimatedBand: HskBand;
  estimatedKnownWords: number;
  recommendedUnitId: string;
  recommendedUnitTitle: string;
  confidence: PlacementConfidence;
  /** Short, plain-English explanation of the confidence label. */
  confidenceReason: string;
  /** The "because ..." sentence the UI shows next to the placement. */
  rationale: string;
}

export interface BuildPlacementTestOptions {
  startBand: HskBand;
  maxItems: number;
  seed: number;
}

// --- deterministic randomness -------------------------------------------------

/**
 * Mulberry32. Coerces anything non-finite to 0 and keeps the whole stream on
 * unsigned 32-bit integers, so the same seed is identical on every runtime.
 */
function mulberry32(seed: number): () => number {
  let state = (Number.isFinite(seed) ? Math.trunc(seed) : 0) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleInPlace<T>(values: T[], rng: () => number): T[] {
  for (let i = values.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const swap = values[i];
    values[i] = values[j];
    values[j] = swap;
  }
  return values;
}

// --- corpus access ------------------------------------------------------------

type NodeFs = typeof import("node:fs");
type NodePath = typeof import("node:path");

/**
 * Read one generated pack. Lazy by design: a client bundle that only imports
 * `gradePlacement` never executes this, so `node:fs` stays out of the browser.
 * A missing pack is an empty array rather than a crash; the builder then
 * returns a shorter (possibly empty) test instead of inventing words.
 */
function readGeneratedJson<T>(name: string): T[] {
  if (typeof process === "undefined") return [];

  const getBuiltinModule = (
    process as typeof process & {
      getBuiltinModule?: (id: string) => unknown;
    }
  ).getBuiltinModule;
  if (typeof getBuiltinModule !== "function") return [];

  try {
    const fs = getBuiltinModule.call(process, "node:fs") as NodeFs;
    const path = getBuiltinModule.call(process, "node:path") as NodePath;
    const file = path.join(process.cwd(), "content", "generated", name);
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as unknown;
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

interface PlacementWord {
  id: string;
  hanzi: string;
  pinyin: string;
  band: HskBand;
  /** meanings[0], whitespace-collapsed. */
  gloss: string;
  /** Every sense, normalised for option de-duplication. */
  senses: string[];
}

const ALL_BANDS: readonly HskBand[] = [1, 2, 3, 4, 5, 6, 7];

function isBand(value: number): value is HskBand {
  return Number.isInteger(value) && value >= 1 && value <= 7;
}

function displayGloss(value: string | null | undefined): string {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

function normalizeGloss(value: string): string {
  return displayGloss(value).toLowerCase();
}

let wordPoolCache: PlacementWord[] | null = null;

function loadWordPool(): PlacementWord[] {
  if (wordPoolCache) return wordPoolCache;

  const raw = readGeneratedJson<Word>("words.json");
  const out: PlacementWord[] = [];
  for (const word of raw) {
    if (!isBand(word.band)) continue;
    if (!word.hanzi || !word.pinyin) continue;

    const gloss = displayGloss(word.meanings[0]);
    if (!gloss || gloss.length > MAX_GLOSS_LENGTH) continue;

    const senses = word.meanings.map(displayGloss).filter(Boolean);
    out.push({
      id: word.id,
      hanzi: word.hanzi,
      pinyin: word.pinyin,
      band: word.band,
      gloss,
      senses,
    });
  }

  // The corpus is already id-ordered. Sorting makes that an explicit contract
  // so a future pack with a different byte order still yields the same test.
  out.sort((a, b) => a.id.localeCompare(b.id));
  wordPoolCache = out;
  return out;
}

let startUnitCache: PlacementStartUnit[] | null = null;

function loadStartUnits(): PlacementStartUnit[] {
  if (startUnitCache) return startUnitCache;

  const units = readGeneratedJson<Unit>("units.json");
  const out: PlacementStartUnit[] = [];
  for (const band of ALL_BANDS) {
    const first = units
      .filter((unit) => unit.band === band)
      .sort((a, b) => a.index - b.index)[0];
    out.push(
      first
        ? { band, unitId: first.id, title: first.title }
        : { band, unitId: `hsk${band}-u001`, title: `${bandLabel(band)}, unit 1` },
    );
  }

  startUnitCache = out;
  return out;
}

// --- item generation ----------------------------------------------------------

function clampItemCount(value: number): number {
  if (!Number.isFinite(value)) return PLACEMENT_DEFAULT_ITEMS;
  return Math.min(PLACEMENT_MAX_ITEMS, Math.max(1, Math.floor(value)));
}

function normalizeSeed(value: number): number {
  return (Number.isFinite(value) ? Math.trunc(value) : 0) >>> 0;
}

/**
 * Split `count` items over the ladder. The remainder goes to the *higher*
 * bands: the floor (band 1) is easy for almost everyone, and the ceiling is
 * where the placement decision is actually made. When there are fewer items
 * than bands, the selected bands are spread evenly so both ends of the ladder
 * are represented instead of dropping the floor or the ceiling.
 */
function allocateQuotas(count: number, bandCount: number): number[] {
  if (bandCount <= 0) return [];
  if (count < bandCount) {
    const picked = new Set<number>();
    for (let i = 0; i < count; i += 1) {
      const at =
        count === 1 ? 0 : Math.round((i * (bandCount - 1)) / (count - 1));
      picked.add(at);
    }
    return Array.from({ length: bandCount }, (_, i) => (picked.has(i) ? 1 : 0));
  }

  const base = Math.floor(count / bandCount);
  const remainder = count % bandCount;
  return Array.from({ length: bandCount }, (_, i) =>
    i >= bandCount - remainder ? base + 1 : base,
  );
}

/**
 * Three glosses from words in a nearby band. `word.meanings[0]` is the target
 * gloss, so a distractor can never be the answer or another sense of the
 * answer word. Nearby means same or adjacent band first; wider bands are only
 * a fallback for a thin corpus, never a source of implausible options.
 */
function pickDistractors(
  word: PlacementWord,
  pool: readonly PlacementWord[],
  rng: () => number,
): string[] {
  const blocked = new Set(word.senses.map(normalizeGloss));
  blocked.add(normalizeGloss(word.gloss));

  const chosen: string[] = [];
  const seen = new Set(blocked);

  for (const maxDistance of [1, 2, 6]) {
    const candidates = pool
      .filter(
        (candidate) =>
          candidate.id !== word.id &&
          candidate.hanzi !== word.hanzi &&
          Math.abs(candidate.band - word.band) <= maxDistance,
      )
      .sort((a, b) => a.id.localeCompare(b.id));

    shuffleInPlace(candidates, rng);

    for (const candidate of candidates) {
      const key = normalizeGloss(candidate.gloss);
      if (seen.has(key)) continue;
      seen.add(key);
      chosen.push(candidate.gloss);
      if (chosen.length >= OPTIONS_PER_ITEM - 1) return chosen;
    }
  }

  return chosen;
}

/**
 * Build a seeded placement test.
 *
 * The ladder always starts at HSK 1 (placement needs a floor) and extends to
 * `startBand + 2`, capped at HSK 7-9. `startBand` is the learner's guess, not a
 * filter: a learner who picks HSK 5 is still measured against the lower bands
 * before the test can recommend HSK 5.
 *
 * Never throws. A missing corpus or a thin band produces fewer items; the test
 * is never padded with invented words or duplicate words.
 */
export function buildPlacementTest(
  options: BuildPlacementTestOptions,
): PlacementTest {
  const startBand = isBand(options.startBand as number)
    ? (options.startBand as HskBand)
    : 1;
  const maxItems = clampItemCount(options.maxItems);
  const seed = normalizeSeed(options.seed);
  const startUnits = loadStartUnits();

  const ceiling = Math.min(7, startBand + LADDER_LOOKAHEAD) as HskBand;
  const ladder: HskBand[] = [];
  for (const band of ALL_BANDS) {
    if (band <= ceiling) ladder.push(band);
  }

  const emptyTest: PlacementTest = {
    startBand,
    maxItems,
    seed,
    bands: [1],
    items: [],
    startUnits,
  };

  const words = loadWordPool();
  if (words.length === 0) return emptyTest;

  const rng = mulberry32(seed);

  // One seeded shuffle per band. Doing this up front keeps the RNG stream
  // independent of which words later become distractors.
  const queues = new Map<HskBand, PlacementWord[]>();
  for (const band of ladder) {
    const queue = words.filter((word) => word.band === band);
    shuffleInPlace(queue, rng);
    queues.set(band, queue);
  }

  const quotas = allocateQuotas(maxItems, ladder.length);
  const remaining = new Map<HskBand, number>(
    ladder.map((band, index) => [band, quotas[index] ?? 0]),
  );

  // Ascending round-robin: band 1, 2, 3, 1, 2, 3 ... Exhausted bands drop out.
  const schedule: HskBand[] = [];
  while (schedule.length < maxItems) {
    let placed = false;
    for (const band of ladder) {
      if (schedule.length >= maxItems) break;
      const left = remaining.get(band) ?? 0;
      if (left <= 0) continue;
      schedule.push(band);
      remaining.set(band, left - 1);
      placed = true;
    }
    if (!placed) break;
  }

  const usedHanzi = new Set<string>();
  const cursors = new Map<HskBand, number>(ladder.map((band) => [band, 0]));
  const items: PlacementItem[] = [];

  for (const band of schedule) {
    const queue = queues.get(band) ?? [];
    let cursor = cursors.get(band) ?? 0;
    let word: PlacementWord | null = null;

    // Skip a word if its hanzi already appeared: a duplicate prompt would make
    // the test look broken even when the ids differ.
    while (cursor < queue.length) {
      const candidate = queue[cursor];
      cursor += 1;
      if (usedHanzi.has(candidate.hanzi)) continue;
      word = candidate;
      break;
    }
    cursors.set(band, cursor);
    if (!word) continue;

    const distractors = pickDistractors(word, words, rng);
    if (distractors.length < OPTIONS_PER_ITEM - 1) continue;

    usedHanzi.add(word.hanzi);

    const itemId = `pl-${word.id}`;
    const candidates = shuffleInPlace(
      [
        { gloss: word.gloss, correct: true },
        ...distractors.map((gloss) => ({ gloss, correct: false })),
      ],
      rng,
    );
    const answerIndex = candidates.findIndex((option) => option.correct);
    if (answerIndex < 0) continue;

    const options: PlacementOption[] = candidates.map((option, index) => ({
      id: `${itemId}:o${index}`,
      gloss: option.gloss,
    }));

    items.push({
      id: itemId,
      wordId: word.id,
      hanzi: word.hanzi,
      pinyin: word.pinyin,
      band,
      options,
      answerId: options[answerIndex].id,
    });
  }

  const bands = [...new Set(items.map((item) => item.band))].sort(
    (a, b) => a - b,
  );

  return {
    startBand,
    maxItems,
    seed,
    bands: bands.length > 0 ? bands : [1],
    items,
    startUnits,
  };
}

// --- grading ------------------------------------------------------------------

/**
 * The band rule, as a pure function of per-band accuracy.
 *
 * - A band is recommended only when that band itself reaches
 *   `DEMONSTRATED_ACCURACY` (70%).
 * - The scan stops at the first answered band below `FLOOR_ACCURACY` (50%),
 *   so a learner cannot skip a band they have clearly failed.
 * - HSK 1 is the floor. If no band is demonstrated (including zero responses
 *   and all-wrong), the honest recommendation is the beginning of the course,
 *   not a guess upward.
 *
 * Unanswered bands are ignored; skipping band 3 does not count as failing it.
 */
export function estimatePlacementBand(
  perBand: readonly BandAccuracy[],
): HskBand {
  let best: HskBand = 1;
  const attempted = perBand
    .filter((row) => row.answered > 0)
    .sort((a, b) => a.band - b.band);

  for (const row of attempted) {
    if (row.accuracy < FLOOR_ACCURACY) break;
    if (row.accuracy >= DEMONSTRATED_ACCURACY && row.band > best) {
      best = row.band;
    }
  }

  return best;
}

/**
 * Expected known words, with two conservative corrections:
 *
 *   1. Guessing: four options means 25% right by chance, so the accuracy is
 *      first rescaled by `(accuracy - 0.25) / 0.75`.
 *   2. Reach: only bands at or below the demonstrated band count in full. The
 *      one band above gets a quarter credit as a ceiling allowance; anything
 *      further up is not credited at all. Without this, 50% in band 3 would
 *      add a chunk of HSK 5 vocabulary and imply competence the learner never
 *      showed.
 *
 * Both corrections are monotone: a correct answer can only raise the estimate.
 */
export function estimateKnownWords(
  perBand: readonly BandAccuracy[],
  estimatedBand: HskBand,
): number {
  let total = 0;

  for (const row of perBand) {
    if (row.answered === 0) continue;

    const corrected = Math.max(
      0,
      (row.accuracy - GUESSING_FLOOR) / (1 - GUESSING_FLOOR),
    );
    if (corrected <= 0) continue;

    const distance = row.band - estimatedBand;
    if (distance > 1) continue;

    const credit = distance === 1 ? CEILING_BAND_CREDIT : 1;
    total += BAND_WORD_COUNTS[row.band] * corrected * credit;
  }

  return Math.round(total);
}

function confidenceFor(
  answered: number,
  perBand: readonly BandAccuracy[],
  estimatedBand: HskBand,
): { label: PlacementConfidence; reason: string } {
  if (answered === 0) {
    return { label: "low", reason: "No items were answered." };
  }
  if (answered < MIN_CONFIDENCE_ANSWERS) {
    return {
      label: "low",
      reason: `Only ${answered} item${answered === 1 ? "" : "s"} answered.`,
    };
  }

  // Consistency is judged at and below the estimate. Bands above it are the
  // ceiling probe and are expected to be weaker; that is the point of them.
  const attempted = perBand.filter(
    (row) => row.answered > 0 && row.band <= estimatedBand,
  );
  if (attempted.length === 0) {
    return {
      label: "low",
      reason: "No answered band sits at or below the estimate.",
    };
  }

  const demonstrated = attempted.filter(
    (row) => row.accuracy >= DEMONSTRATED_ACCURACY,
  );
  if (demonstrated.length === 0) {
    return {
      label: "low",
      reason: `No band reached the ${Math.round(DEMONSTRATED_ACCURACY * 100)}% demonstration threshold.`,
    };
  }

  const accuracies = attempted.map((row) => row.accuracy);
  const spread = Math.max(...accuracies) - Math.min(...accuracies);
  const spreadPoints = Math.round(spread * 100);

  if (answered >= HIGH_CONFIDENCE_ANSWERS && spread <= HIGH_CONFIDENCE_SPREAD) {
    return {
      label: "high",
      reason: `${answered} items answered, with band accuracies within ${spreadPoints} points at and below ${bandLabel(estimatedBand)}.`,
    };
  }
  if (
    answered >= MEDIUM_CONFIDENCE_ANSWERS &&
    spread <= MEDIUM_CONFIDENCE_SPREAD
  ) {
    return {
      label: "medium",
      reason: `${answered} items answered, with band accuracies within ${spreadPoints} points at and below ${bandLabel(estimatedBand)}.`,
    };
  }

  return {
    label: "low",
    reason: `${answered} items answered, but band accuracies varied by ${spreadPoints} points.`,
  };
}

function buildRationale(
  answered: number,
  correct: number,
  perBand: readonly BandAccuracy[],
  estimatedBand: HskBand,
  topBand: HskBand | null,
): string {
  if (answered === 0) {
    return "No answers were recorded, so the estimate stays at the HSK 1 floor rather than guessing upward.";
  }

  const percent = Math.round((correct / answered) * 100);
  const parts: string[] = [
    `You answered ${correct} of ${answered} correctly (${percent}%).`,
  ];

  const demonstrated = perBand
    .filter(
      (row) =>
        row.answered > 0 &&
        row.band <= estimatedBand &&
        row.accuracy >= DEMONSTRATED_ACCURACY,
    )
    .sort((a, b) => a.band - b.band)
    .pop();

  if (demonstrated) {
    parts.push(
      `${bandLabel(demonstrated.band)} was the highest band you demonstrated (${demonstrated.correct}/${demonstrated.answered}, ${Math.round(
        demonstrated.accuracy * 100,
      )}%).`,
    );
  } else {
    parts.push(
      `No answered band reached the ${Math.round(
        DEMONSTRATED_ACCURACY * 100,
      )}% needed to demonstrate a band, so the estimate stays at the ${bandLabel(1)} floor.`,
    );
  }

  const blocker = perBand.find(
    (row) =>
      row.answered > 0 &&
      row.band > estimatedBand &&
      row.accuracy < DEMONSTRATED_ACCURACY,
  );

  if (blocker) {
    parts.push(
      `${bandLabel(blocker.band)} scored ${Math.round(
        blocker.accuracy * 100,
      )}%, so the estimate stops at ${bandLabel(estimatedBand)}.`,
    );
  } else if (topBand !== null && estimatedBand >= topBand) {
    parts.push(
      `${bandLabel(estimatedBand)} was the top band in this ladder, so these items cannot place you higher.`,
    );
  }

  return parts.join(" ");
}

/**
 * Turn graded answers into a placement. Pure and defensive: unknown items,
 * duplicate answers and missing arrays are ignored rather than thrown.
 *
 * This is exported so the threshold rules can be tested with synthetic
 * answers; the UI normally calls `gradePlacement`.
 */
export function buildPlacementResult(
  test: PlacementTest,
  answers: ReadonlyArray<PlacementAnswer>,
): PlacementResult {
  const items = test && Array.isArray(test.items) ? test.items : [];
  const itemById = new Map(items.map((item) => [item.id, item]));

  const accepted: PlacementAnswer[] = [];
  const seen = new Set<string>();
  for (const answer of Array.isArray(answers) ? answers : []) {
    if (!answer || typeof answer.itemId !== "string") continue;
    if (seen.has(answer.itemId)) continue;
    const item = itemById.get(answer.itemId);
    if (!item) continue;
    seen.add(answer.itemId);
    accepted.push({
      itemId: item.id,
      band: item.band,
      correct: answer.correct === true,
    });
  }

  const itemBands = [...new Set(items.map((item) => item.band))].sort(
    (a, b) => a - b,
  );
  const declaredBands = Array.isArray(test?.bands) ? test.bands : [];
  const bands = [...new Set([...declaredBands, ...itemBands])]
    .filter((band) => isBand(band))
    .sort((a, b) => a - b);
  const resultBands: HskBand[] = bands.length > 0 ? bands : [1];

  const perBand: BandAccuracy[] = resultBands.map((band) => {
    const total = items.filter((item) => item.band === band).length;
    const forBand = accepted.filter((answer) => answer.band === band);
    const correct = forBand.filter((answer) => answer.correct).length;
    const answered = forBand.length;
    return {
      band,
      total,
      answered,
      correct,
      accuracy: answered > 0 ? correct / answered : 0,
    };
  });

  const answered = accepted.length;
  const correct = accepted.filter((answer) => answer.correct).length;
  const estimatedBand = estimatePlacementBand(perBand);
  const estimatedKnownWords = estimateKnownWords(perBand, estimatedBand);
  const confidence = confidenceFor(answered, perBand, estimatedBand);

  const startUnits = Array.isArray(test?.startUnits) ? test.startUnits : [];
  const startUnit = startUnits.find((unit) => unit.band === estimatedBand);
  const recommendedUnitId = startUnit?.unitId ?? `hsk${estimatedBand}-u001`;
  const recommendedUnitTitle =
    startUnit?.title ?? `${bandLabel(estimatedBand)}, unit 1`;

  const topBand = itemBands.length > 0 ? itemBands[itemBands.length - 1] : null;

  return {
    answered,
    totalItems: items.length,
    correct,
    overallAccuracy: answered > 0 ? correct / answered : 0,
    perBand,
    estimatedBand,
    estimatedKnownWords,
    recommendedUnitId,
    recommendedUnitTitle,
    confidence: confidence.label,
    confidenceReason: confidence.reason,
    rationale: buildRationale(
      answered,
      correct,
      perBand,
      estimatedBand,
      topBand,
    ),
  };
}

/**
 * Grade responses against a test.
 *
 * - Unknown item ids are ignored.
 * - The first response for an item wins; later duplicates are ignored.
 * - An unknown option id on a known item counts as an answered, wrong item.
 * - Zero responses returns HSK 1, low confidence and the first unit of HSK 1.
 *
 * Never throws.
 */
export function gradePlacement(
  test: PlacementTest,
  responses: ReadonlyArray<PlacementResponse> | null | undefined,
): PlacementResult {
  const items = test && Array.isArray(test.items) ? test.items : [];
  const itemById = new Map(items.map((item) => [item.id, item]));

  const answers: PlacementAnswer[] = [];
  const seen = new Set<string>();

  if (Array.isArray(responses)) {
    for (const response of responses) {
      if (!response || typeof response.itemId !== "string") continue;
      if (seen.has(response.itemId)) continue;
      const item = itemById.get(response.itemId);
      if (!item) continue;

      seen.add(response.itemId);
      answers.push({
        itemId: item.id,
        band: item.band,
        correct: response.optionId === item.answerId,
      });
    }
  }

  return buildPlacementResult(test, answers);
}
