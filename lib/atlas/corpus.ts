import type { Milestone, Tier } from "./graph";

/**
 * The input supply problem.
 *
 * A guided path is only half the cost of learning Chinese. The other half is
 * *material*: hours of listening and reading that sit at 95–98% coverage, where
 * the learner understands almost everything and acquires the rest from context.
 *
 * Those hours are not interchangeable. Native television is 100% comprehensible
 * to a native speaker and roughly 0% comprehensible to a beginner, so a corpus
 * of 100,000 hours does not give a beginner 100,000 usable hours — it gives them
 * almost none. The usable fraction rises steeply with vocabulary, and that is
 * why the library is measured in tens of thousands of hours while the path
 * itself is measured in thousands.
 *
 * Two consequences drive the build plan:
 *
 * 1. **At the bottom, you must author.** Below roughly 3,000 words almost
 *    nothing native is usable. Graded material has to be made — but this is
 *    finite: a few thousand hours covers every level a beginner passes through.
 * 2. **Above that, you must index.** From 4,000 words the native corpus becomes
 *    usable in bulk, and it already exists. Chinese broadcasters alone emit more
 *    hours every year than the entire indexed requirement. The work is levelling
 *    and annotating, not producing.
 *
 * Two multipliers keep the numbers honest:
 *
 * - `REDUNDANCY` — a learner cannot be handed one fixed playlist. Material has
 *   to be re-encountered in different contexts for the vocabulary to stick.
 * - `VARIETY` — one pass through each level is not a library. A learner needs
 *   several parallel options at every level so that interest, not scarcity,
 *   decides what they read next.
 *
 * The numbers below are modelling estimates, not measurements from a labelled
 * corpus. They are labelled as such wherever they appear.
 */

/** Coverage of general native text for a given known-word count. */
export interface CoveragePoint {
  words: number;
  /** Fraction of running words in general native text that the learner knows. */
  coverage: number;
}

/**
 * Approximations consistent with the lexical-coverage literature (Nation;
 * van Zeeland & Schmitt) adapted to Chinese, where compounding makes a given
 * word count cover slightly more text than in English.
 */
export const COVERAGE_CURVE: CoveragePoint[] = [
  { words: 0, coverage: 0 },
  { words: 500, coverage: 0.62 },
  { words: 1_000, coverage: 0.72 },
  { words: 1_500, coverage: 0.78 },
  { words: 2_000, coverage: 0.82 },
  { words: 3_000, coverage: 0.87 },
  { words: 4_000, coverage: 0.905 },
  { words: 5_000, coverage: 0.925 },
  { words: 8_000, coverage: 0.955 },
  { words: 9_000, coverage: 0.962 },
  { words: 15_000, coverage: 0.98 },
  { words: 20_000, coverage: 0.988 },
];

/** Coverage of unadapted native text at a given vocabulary size. */
export function coverageFor(words: number): number {
  if (words <= 0) return 0;
  const points = COVERAGE_CURVE;
  const last = points[points.length - 1];
  if (words >= last.words) return last.coverage;

  for (let index = 1; index < points.length; index += 1) {
    const right = points[index];
    if (words > right.words) continue;
    const left = points[index - 1];
    const span = right.words - left.words;
    const ratio = span === 0 ? 0 : (words - left.words) / span;
    return left.coverage + ratio * (right.coverage - left.coverage);
  }
  return last.coverage;
}

/** Coverage at which material stops being study and starts being input. */
export const USABLE_COVERAGE = 0.95;

/**
 * Fraction of the general native corpus that can serve as extensive input at a
 * given vocabulary size. Zero below the point where native material is usable
 * at all — that zero is the reason graded content has to be authored.
 */
export function usableFraction(words: number): number {
  const coverage = coverageFor(words);
  if (coverage <= 0.82) return 0;
  if (coverage >= 0.96) return 0.95;
  // Steep, because the corpus difficulty distribution is concentrated near where
  // most learners sit. Small vocabulary gains unlock disproportionate material.
  const t = (coverage - 0.82) / (0.96 - 0.82);
  return Math.min(0.95, Math.pow(t, 3) * 0.9);
}

/** Below this vocabulary, native material cannot carry a curriculum. */
export const AUTHORED_CEILING_WORDS = 3_000;

/** Extra hours of the same level needed so items re-encounter in new contexts. */
export const REDUNDANCY = 1.3;

/** Parallel options needed per level so that interest, not scarcity, decides. */
export const VARIETY = 3;

export interface CorpusRequirement {
  tier: Tier;
  /** Vocabulary a learner has at this tier. */
  words: number;
  /** Guided input hours the atlas schedules at this tier. */
  guidedHours: number;
  coverage: number;
  usableFraction: number;
  /** Where the material has to come from. */
  source: "authored" | "indexed";
  /** Hours that must exist in the library at this tier, after multipliers. */
  libraryHours: number;
}

/** Map a tier to the vocabulary milestone that defines it. */
export const TIER_WORDS: Record<Tier, number> = {
  1: 500,
  2: 1_500,
  3: 4_000,
  4: 9_000,
  5: 20_000,
};

/**
 * How much material each tier needs, and whether it must be authored or can be
 * indexed from the existing native corpus.
 */
export function corpusRequirements(
  milestones: Milestone[],
  tierWords: Record<Tier, number> = TIER_WORDS,
): CorpusRequirement[] {
  const tiers: Tier[] = [1, 2, 3, 4, 5];
  return tiers.map((tier) => {
    const guidedHours = milestones
      .filter((milestone) => milestone.tier === tier)
      .reduce((sum, milestone) => sum + milestone.inputHours, 0);

    const words = tierWords[tier];
    const coverage = coverageFor(words);
    const fraction = usableFraction(words);
    const authored = words < AUTHORED_CEILING_WORDS;

    // Authored content is made to order, so the pool is the guided hours plus
    // redundancy. Indexed content is drawn from a much larger corpus, so the
    // pool is whatever it takes to find the guided hours at this coverage.
    const baseHours = authored ? guidedHours * REDUNDANCY : guidedHours / Math.max(fraction, 0.05);

    return {
      tier,
      words,
      guidedHours,
      coverage,
      usableFraction: fraction,
      source: authored ? "authored" : "indexed",
      libraryHours: baseHours * VARIETY,
    };
  });
}

export interface LibraryPlan {
  requirements: CorpusRequirement[];
  /** Hours of graded material that must be written. The only part that is made. */
  authoredHours: number;
  /** Hours of existing native material that must be levelled and annotated. */
  indexedHours: number;
  /** Total hours in the library, authored plus indexed. */
  totalHours: number;
  /** Human hours of work to produce the authored hours. */
  productionEffortHours: number;
  /** How many times annual native production exceeds the indexed requirement. */
  supplyRatio: number;
}

/**
 * What one hour of graded content costs to produce, in hours of work. Audio with
 * a transcript, translation, coverage analysis and a slow version is not cheap;
 * this is the ratio the build plan budgets with.
 */
export const PRODUCTION_HOURS_PER_CONTENT_HOUR = 6;

export function libraryPlan(milestones: Milestone[]): LibraryPlan {
  const requirements = corpusRequirements(milestones);
  const authored = requirements
    .filter((requirement) => requirement.source === "authored")
    .reduce((sum, requirement) => sum + requirement.libraryHours, 0);
  const indexed = requirements
    .filter((requirement) => requirement.source === "indexed")
    .reduce((sum, requirement) => sum + requirement.libraryHours, 0);

  return {
    requirements,
    authoredHours: authored,
    indexedHours: indexed,
    totalHours: authored + indexed,
    productionEffortHours: authored * PRODUCTION_HOURS_PER_CONTENT_HOUR,
    supplyRatio: indexed > 0 ? annualNativeSupply() / indexed : 0,
  };
}

/** Human hours to level and annotate an indexed hour of media. */
export const INDEXING_HOURS_PER_MEDIA_HOUR = 0.15;

export function indexingEffortHours(indexedHours: number): number {
  return indexedHours * INDEXING_HOURS_PER_MEDIA_HOUR;
}

/**
 * Supply that already exists, for scale. China Central Television operates more
 * than twenty channels broadcasting around the clock; a single channel emits
 * 8,760 hours a year.
 */
export const EXISTING_SUPPLY = {
  cctvChannels: 20,
  hoursPerChannelPerYear: 8_760,
  /** Hours of Chinese television produced per year at that channel count. */
  tvHoursPerYear: 20 * 8_760,
  /** Conservative estimate of podcast and radio hours per year. */
  audioHoursPerYear: 50_000,
  /** Feature films and drama series released per year. */
  dramaHoursPerYear: 20_000,
} as const;

/** Hours of Chinese media produced per year, before any indexing. */
export function annualNativeSupply(): number {
  return (
    EXISTING_SUPPLY.tvHoursPerYear +
    EXISTING_SUPPLY.audioHoursPerYear +
    EXISTING_SUPPLY.dramaHoursPerYear
  );
}
