#!/usr/bin/env node
/**
 * Audio budget report.
 *
 *   pnpm tsx scripts/audio-report.ts
 *
 * Reads the generated spine, rebuilds every lesson script, and reports the
 * static-audio budget per HSK band. No network calls and no writes: this is
 * the number you check before spending money.
 *
 * Counting rules (they mirror scripts/generate-audio.ts exactly):
 *   - Segments: every timeline segment, including silences and response gaps.
 *   - Keys: distinct `audioKey`s used by the band (segments need both
 *     `speak.text` and `audioKey` to be pre-generatable).
 *   - Spoken chars: every `speak.text` occurrence, including lines with no
 *     pre-generated file.
 *   - New chars / cost: distinct (lang, text) pairs, allocated to the first
 *     band that needs them. That is the actual one-time synthesis bill, and
 *     it makes the per-band rows sum to the total.
 *   - Minutes: lesson runtime from `script.totalMs` (includes response gaps).
 */

import { BAND_LABELS, HSK_BANDS, type HskBand } from "@/content/schema";
import { scriptAudioKeys, scriptCharacterCount } from "@/lib/audio/build-lesson";
import { COST_PER_MILLION_CHARS, estimateCostUsd, slugFor } from "@/lib/audio/tts";
import { getLessonScript, getUnits } from "@/lib/content/load";
import type { LessonScript } from "@/lib/audio/types";

interface BandRow {
  band: HskBand;
  label: string;
  units: number;
  segments: number;
  keys: number;
  spokenChars: number;
  newChars: number;
  ms: number;
}

function codePointLength(text: string): number {
  return Array.from(text).length;
}

function collectBand(
  band: HskBand,
  seenSlugs: Set<string>,
  seenKeys: Set<string>,
): BandRow {
  const units = getUnits(band);
  const row: BandRow = {
    band,
    label: BAND_LABELS[band],
    units: units.length,
    segments: 0,
    keys: 0,
    spokenChars: 0,
    newChars: 0,
    ms: 0,
  };

  const bandKeys = new Set<string>();

  for (const unit of units) {
    const built = getLessonScript(unit.id);
    if (!built) continue;
    const script: LessonScript = built.script;

    row.segments += script.segments.length;
    row.spokenChars += scriptCharacterCount(script);
    row.ms += script.totalMs;

    for (const key of scriptAudioKeys(script)) {
      bandKeys.add(key);
      seenKeys.add(key);
    }

    for (const segment of script.segments) {
      const speak = segment.speak;
      if (!speak?.text || !segment.audioKey) continue;

      const lang = speak.lang ?? "zh";
      const slug = slugFor(speak.text, lang);
      if (seenSlugs.has(slug)) continue;

      // First band to need this clip pays for it.
      seenSlugs.add(slug);
      row.newChars += codePointLength(speak.text);
    }
  }

  row.keys = bandKeys.size;
  return row;
}

function pad(value: string, width: number, align: "left" | "right" = "right"): string {
  return align === "left" ? value.padEnd(width) : value.padStart(width);
}

function integer(value: number): string {
  return value.toLocaleString("en-US");
}

function minutes(ms: number): string {
  return (ms / 60_000).toFixed(1);
}

function money(usd: number): string {
  return `$${usd.toFixed(4)}`;
}

function printRow(cells: string[]): void {
  console.log(cells.join(" "));
}

function main(): void {
  const rows: BandRow[] = [];
  const seenSlugs = new Set<string>();
  const allKeys = new Set<string>();

  for (const band of HSK_BANDS) {
    rows.push(collectBand(band, seenSlugs, allKeys));
  }

  const total: BandRow = {
    band: 1,
    label: "TOTAL",
    units: 0,
    segments: 0,
    keys: 0,
    spokenChars: 0,
    newChars: 0,
    ms: 0,
  };

  for (const row of rows) {
    total.units += row.units;
    total.segments += row.segments;
    total.spokenChars += row.spokenChars;
    total.newChars += row.newChars;
    total.ms += row.ms;
  }

  // Keys are distinct across the whole spine, not the sum of band counts.
  total.keys = allKeys.size;

  console.log("Static audio budget (source: content/generated, no network, no writes)");
  console.log("");

  const heading = [
    pad("Band", 10, "left"),
    pad("Units", 7),
    pad("Segments", 10),
    pad("Keys", 7),
    pad("Spoken chars", 14),
    pad("New chars", 11),
    pad("Audio min", 11),
    pad("Est. cost", 12),
  ];
  printRow(heading);
  printRow(heading.map((cell) => "-".repeat(cell.length)));

  for (const row of rows) {
    printRow([
      pad(row.label, 10, "left"),
      pad(integer(row.units), 7),
      pad(integer(row.segments), 10),
      pad(integer(row.keys), 7),
      pad(integer(row.spokenChars), 14),
      pad(integer(row.newChars), 11),
      pad(minutes(row.ms), 11),
      pad(money(estimateCostUsd(row.newChars)), 12),
    ]);
  }

  printRow(heading.map((cell) => "-".repeat(cell.length)));
  printRow([
    pad(total.label, 10, "left"),
    pad(integer(total.units), 7),
    pad(integer(total.segments), 10),
    pad(integer(total.keys), 7),
    pad(integer(total.spokenChars), 14),
    pad(integer(total.newChars), 11),
    pad(minutes(total.ms), 11),
    pad(money(estimateCostUsd(total.newChars)), 12),
  ]);

  console.log("");
  console.log(
    `One-time synthesis cost at $${COST_PER_MILLION_CHARS}/1M characters: ` +
      `${money(estimateCostUsd(total.newChars))} for ${integer(total.newChars)} unique characters.`,
  );
  console.log(
    "New chars and cost are allocated to the first band that needs a clip; " +
      "Keys in TOTAL are distinct across the spine.",
  );
  console.log("Audio minutes are lesson runtime (script.totalMs), including response gaps.");
}

main();
