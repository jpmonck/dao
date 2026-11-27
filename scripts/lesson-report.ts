#!/usr/bin/env node
/**
 * Lesson shape report.
 *
 *   pnpm tsx scripts/lesson-report.ts
 *
 * Rebuilds every generated lesson script offline (no DB, no network, no
 * writes) and reports, per HSK band:
 *
 *   - units and lesson length (mean / median minutes)
 *   - segments per minute (timeline density; includes response gaps)
 *   - share of segments that demand production (a segment with `expect`)
 *   - share of segments that are listening-only (audio, no `expect`)
 *   - estimated learner responses per lesson (one per `expect` segment)
 *
 * The last block lists the 10 longest and 10 shortest lessons by minutes.
 */

import { BAND_LABELS, HSK_BANDS, type HskBand } from "@/content/schema";
import { getLessonScript, getUnits } from "@/lib/content/load";

interface LessonRow {
  id: string;
  band: HskBand;
  title: string;
  minutes: number;
  segments: number;
  production: number;
  listeningOnly: number;
  responses: number;
}

interface BandRow {
  band: HskBand;
  label: string;
  units: number;
  totalMinutes: number;
  totalSegments: number;
  totalProduction: number;
  totalListeningOnly: number;
  totalResponses: number;
  medianMinutes: number;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function collectLesson(unitId: string): LessonRow | null {
  const built = getLessonScript(unitId);
  if (!built) return null;
  const script = built.script;

  let production = 0;
  let listeningOnly = 0;
  for (const segment of script.segments) {
    if (segment.expect) {
      production += 1;
      continue;
    }
    if (segment.speak?.text || segment.audioKey) listeningOnly += 1;
  }

  return {
    id: script.id,
    band: script.band,
    title: script.title,
    minutes: script.totalMs / 60_000,
    segments: script.segments.length,
    production,
    listeningOnly,
    responses: production,
  };
}

function pad(
  value: string,
  width: number,
  align: "left" | "right" = "right",
): string {
  return align === "left" ? value.padEnd(width) : value.padStart(width);
}

function pct(part: number, whole: number): string {
  return whole === 0 ? "—" : `${((part / whole) * 100).toFixed(1)}%`;
}

function printRow(cells: string[]): void {
  console.log(cells.join(" "));
}

function printLessons(
  heading: string,
  lessons: LessonRow[],
  direction: "longest" | "shortest",
): void {
  console.log("");
  console.log(heading);
  printRow([
    pad("#", 3),
    pad("Lesson id", 20, "left"),
    pad("Band", 8, "left"),
    pad("Minutes", 9),
    pad("Title", 28, "left"),
  ]);
  printRow([3, 20, 8, 9, 28].map((width) => "-".repeat(width)));

  lessons.slice(0, 10).forEach((lesson, index) => {
    printRow([
      pad(String(index + 1), 3),
      pad(lesson.id, 20, "left"),
      pad(BAND_LABELS[lesson.band], 8, "left"),
      pad(lesson.minutes.toFixed(1), 9),
      pad(lesson.title, 28, "left"),
    ]);
  });

  // Hint at the sort direction so the two blocks cannot be confused.
  console.log(
    `(${direction} first; ${lessons.length} lessons scanned for this block)`,
  );
}

function main(): void {
  const lessons: LessonRow[] = [];
  for (const unit of getUnits()) {
    const row = collectLesson(unit.id);
    if (row) lessons.push(row);
  }

  const bands: BandRow[] = [];
  for (const band of HSK_BANDS) {
    const inBand = lessons.filter((lesson) => lesson.band === band);
    const row: BandRow = {
      band,
      label: BAND_LABELS[band],
      units: inBand.length,
      totalMinutes: 0,
      totalSegments: 0,
      totalProduction: 0,
      totalListeningOnly: 0,
      totalResponses: 0,
      medianMinutes: median(inBand.map((lesson) => lesson.minutes)),
    };
    for (const lesson of inBand) {
      row.totalMinutes += lesson.minutes;
      row.totalSegments += lesson.segments;
      row.totalProduction += lesson.production;
      row.totalListeningOnly += lesson.listeningOnly;
      row.totalResponses += lesson.responses;
    }
    bands.push(row);
  }

  const totals: BandRow = {
    band: 1,
    label: "TOTAL",
    units: 0,
    totalMinutes: 0,
    totalSegments: 0,
    totalProduction: 0,
    totalListeningOnly: 0,
    totalResponses: 0,
    medianMinutes: median(lessons.map((lesson) => lesson.minutes)),
  };
  for (const row of bands) {
    totals.units += row.units;
    totals.totalMinutes += row.totalMinutes;
    totals.totalSegments += row.totalSegments;
    totals.totalProduction += row.totalProduction;
    totals.totalListeningOnly += row.totalListeningOnly;
    totals.totalResponses += row.totalResponses;
  }

  console.log(
    "Lesson shape report (source: content/generated, offline, no writes)",
  );
  console.log("");

  const heading = [
    pad("Band", 8, "left"),
    pad("Units", 6),
    pad("Mean min", 9),
    pad("Median min", 11),
    pad("Seg/min", 8),
    pad("Production", 11),
    pad("Listening", 10),
    pad("Responses", 10),
  ];
  printRow(heading);
  printRow(heading.map((cell) => "-".repeat(cell.length)));

  const printBand = (row: BandRow) => {
    const meanMinutes = row.units === 0 ? 0 : row.totalMinutes / row.units;
    const segmentsPerMinute =
      row.totalMinutes === 0 ? 0 : row.totalSegments / row.totalMinutes;
    const responsesPerLesson =
      row.units === 0 ? 0 : row.totalResponses / row.units;

    printRow([
      pad(row.label, 8, "left"),
      pad(String(row.units), 6),
      pad(meanMinutes.toFixed(1), 9),
      pad(row.medianMinutes.toFixed(1), 11),
      pad(segmentsPerMinute.toFixed(2), 8),
      pad(pct(row.totalProduction, row.totalSegments), 11),
      pad(pct(row.totalListeningOnly, row.totalSegments), 10),
      pad(responsesPerLesson.toFixed(1), 10),
    ]);
  };

  for (const row of bands) printBand(row);
  printRow(heading.map((cell) => "-".repeat(cell.length)));
  printBand(totals);

  console.log("");
  console.log(
    "Production = segments with an `expect` gap (one learner response each).",
  );
  console.log(
    "Listening = audio segments without an `expect`; silent beats are neither.",
  );

  const sorted = [...lessons].sort((a, b) => b.minutes - a.minutes);
  printLessons("Longest lessons by minutes", sorted, "longest");
  printLessons(
    "Shortest lessons by minutes",
    [...sorted].reverse(),
    "shortest",
  );
}

main();
