/**
 * Lesson-audio coverage audit.
 *
 * The manifest check in `scripts/verify-audio.ts` answers "is every manifest
 * entry backed by bytes?". That is not the same question as "does every lesson
 * have the clips it asks for": a lesson can reference an `audioKey` that was
 * never generated, and an empty manifest is perfectly consistent with an empty
 * disk while every lesson silently falls back to browser speech.
 *
 * This module answers the second question. It is pure and takes the lesson
 * keys plus the manifest and a file-existence probe, so the gate can be tested
 * without a network or a populated `public/audio`.
 */

import type { HskBand } from "@/content/schema";

export interface CoverageLesson {
  unitId: string;
  band: HskBand;
  /** Keys the lesson builder emits for this unit (`scriptAudioKeys`). */
  keys: ReadonlyArray<string>;
}

export interface CoverageBandRow {
  band: HskBand;
  lessons: number;
  /** Lessons whose every required key has a manifest entry and a file. */
  complete: number;
  /** Required key occurrences summed over the band's lessons. */
  required: number;
  /** Required key occurrences that resolve to a manifest entry and a file. */
  covered: number;
  /** Distinct keys this band needs that are missing. */
  missingKeys: string[];
  /** Units with at least one missing key, in curriculum order. */
  incompleteUnits: string[];
}

export interface CoverageReport {
  /** False when any required key has no entry or no file. */
  ok: boolean;
  bands: CoverageBandRow[];
  lessons: number;
  complete: number;
  required: number;
  covered: number;
  /** Distinct required keys with no manifest entry or no file. */
  missingKeys: string[];
  /** Every unit with at least one missing key, in curriculum order. */
  incompleteUnits: string[];
}

export interface CoverageOptions {
  /**
   * Same-origin manifests are checked file by file. When clips live behind a
   * `base`, the caller has already sampled reachability and only entry
   * presence can be checked here.
   */
  checkFiles: boolean;
  exists: (pathname: string) => boolean;
}

/**
 * Audit every lesson's required keys against the manifest.
 *
 * `entries` maps audioKey -> `/audio/<lang>/<sha1>.mp3`, exactly as
 * `audioIndex().entries` does. A key counts as covered only when the entry
 * exists and, for a same-origin manifest, the file is on disk.
 */
export function auditLessonCoverage(
  lessons: ReadonlyArray<CoverageLesson>,
  entries: Readonly<Record<string, string>>,
  options: CoverageOptions,
): CoverageReport {
  const byBand = new Map<HskBand, CoverageBandRow>();
  const allMissing = new Set<string>();
  const incomplete: string[] = [];

  let totalRequired = 0;
  let totalCovered = 0;
  let completeLessons = 0;

  for (const lesson of lessons) {
    let row = byBand.get(lesson.band);
    if (!row) {
      row = {
        band: lesson.band,
        lessons: 0,
        complete: 0,
        required: 0,
        covered: 0,
        missingKeys: [],
        incompleteUnits: [],
      };
      byBand.set(lesson.band, row);
    }

    row.lessons += 1;
    const bandMissing = new Set(row.missingKeys);
    let lessonMissing = 0;

    for (const key of lesson.keys) {
      row.required += 1;
      totalRequired += 1;

      const pathname = entries[key];
      const hasFile = Boolean(pathname) && (!options.checkFiles || options.exists(pathname));
      if (pathname && hasFile) {
        row.covered += 1;
        totalCovered += 1;
      } else {
        lessonMissing += 1;
        bandMissing.add(key);
        allMissing.add(key);
      }
    }

    row.missingKeys = [...bandMissing];
    if (lessonMissing === 0) {
      row.complete += 1;
      completeLessons += 1;
    } else {
      row.incompleteUnits.push(lesson.unitId);
      incomplete.push(lesson.unitId);
    }
  }

  const bands = [...byBand.values()].sort((a, b) => a.band - b.band);
  return {
    ok: allMissing.size === 0,
    bands,
    lessons: lessons.length,
    complete: completeLessons,
    required: totalRequired,
    covered: totalCovered,
    missingKeys: [...allMissing],
    incompleteUnits: incomplete,
  };
}
