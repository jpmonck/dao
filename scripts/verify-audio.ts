#!/usr/bin/env node
/**
 * Audio gate.
 *
 *   pnpm audio:verify
 *
 * Two different questions, both fatal:
 *
 * - **Drift.** A manifest entry whose bytes are neither on disk nor reachable
 *   at the recorded base means the runtime will hand the player a URL that
 *   404s. That must fail the build.
 * - **Coverage.** Every lesson script names the clips it is built from
 *   (`getLessonScript(...).audioKeys`). A required key with no manifest entry
 *   was never generated; it is not "partial coverage", it is a lesson that
 *   silently falls back to browser speech. That also fails.
 *
 * This second check is the one that was missing. The disk-drift check alone
 * passes on a manifest that is internally consistent with an almost-empty
 * `public/audio`, which is exactly how "manifest is consistent with disk"
 * sat next to 16/60 complete lessons.
 *
 * When the manifest carries a `base`, the clips live in object storage:
 * checking every URL on each build would be slow and flaky, so a small sample
 * is fetched and entry presence is trusted. A same-origin manifest is checked
 * file by file, because that check is free.
 */

import fs from "node:fs";
import path from "node:path";

import { BAND_LABELS, type HskBand } from "@/content/schema";
import { auditLessonCoverage, type CoverageLesson } from "@/lib/audio/coverage";
import { audioIndex, resolveAudioUrl } from "@/lib/audio/manifest";
import { getLessonScript, getUnits } from "@/lib/content/load";

const AUDIO_DIR = path.join(process.cwd(), "public", "audio");
const SAMPLE_SIZE = 5;
const MAX_KEY_SAMPLES = 10;

function fileFor(pathname: string): string {
  return path.join(AUDIO_DIR, pathname.replace(/^\/audio\//, ""));
}

/** HEAD a handful of clips. Five failures is a broken base; five 200s is enough. */
async function sampleReachable(base: string, entries: Array<[string, string]>): Promise<boolean> {
  const sample = entries.slice(0, SAMPLE_SIZE);
  const results = await Promise.all(
    sample.map(async ([key, pathname]) => {
      const url = resolveAudioUrl(pathname, base);
      try {
        const response = await fetch(url, { method: "HEAD" });
        return { key, url, ok: response.ok, status: String(response.status) };
      } catch (error) {
        return { key, url, ok: false, status: (error as Error).message.slice(0, 60) };
      }
    }),
  );

  const bad = results.filter((result) => !result.ok);
  if (bad.length > 0) {
    console.error(`audio: ${bad.length} of ${sample.length} sampled clips are unreachable at ${base}.`);
    for (const result of bad) console.error(`  ${result.key} -> ${result.url} (${result.status})`);
    console.error("Re-run 'pnpm audio:upload' or fix the manifest base.");
    return false;
  }

  console.log(`audio: base ${base}; ${sample.length} sampled clips reachable.`);
  return true;
}

/** Build the exact key set each lesson script asks for. */
function requiredLessons(): CoverageLesson[] {
  const lessons: CoverageLesson[] = [];
  for (const unit of getUnits()) {
    const built = getLessonScript(unit.id);
    if (!built) continue;
    lessons.push({ unitId: unit.id, band: unit.band as HskBand, keys: built.audioKeys });
  }
  return lessons;
}

async function main(): Promise<void> {
  const index = audioIndex();
  const entries = Object.entries(index.entries);
  let failed = false;

  // --- Drift -------------------------------------------------------------
  if (index.base) {
    if (!(await sampleReachable(index.base, entries))) failed = true;
  } else {
    const missingFiles = entries.filter(([, pathname]) => !fs.existsSync(fileFor(pathname)));
    if (missingFiles.length > 0) {
      console.error(
        `audio: ${missingFiles.length} manifest entr${missingFiles.length === 1 ? "y" : "ies"} point at missing files.`,
      );
      for (const [key, pathname] of missingFiles.slice(0, MAX_KEY_SAMPLES)) {
        console.error(`  ${key} -> ${pathname}`);
      }
      if (missingFiles.length > MAX_KEY_SAMPLES) {
        console.error(`  … and ${missingFiles.length - MAX_KEY_SAMPLES} more`);
      }
      console.error("Re-run 'pnpm audio:generate' or restore the files before shipping.");
      failed = true;
    } else if (entries.length > 0) {
      console.log("audio: manifest is consistent with disk.");
    } else {
      console.log("audio: no manifest entries. Checking required lesson clips next.");
    }
  }

  // --- Coverage ----------------------------------------------------------
  const lessons = requiredLessons();
  const report = auditLessonCoverage(lessons, index.entries, {
    // A storage base cannot be checked key by key here; the sample above is
    // the reachability gate for those manifests.
    checkFiles: !index.base,
    exists: (pathname) => fs.existsSync(fileFor(pathname)),
  });

  console.log("");
  console.log("band    lessons  complete   keys");
  console.log("----------------------------------------");
  for (const row of report.bands) {
    const pct = row.required > 0 ? Math.round((row.covered / row.required) * 100) : 0;
    console.log(
      `${String(row.band).padEnd(7)} ${String(row.lessons).padStart(7)} ` +
        `${String(row.complete).padStart(9)}   ${row.covered}/${row.required} (${pct}%)` +
        (row.missingKeys.length > 0 ? ` · ${row.missingKeys.length} missing` : ""),
    );
  }
  console.log(
    `${"total".padEnd(7)} ${String(report.lessons).padStart(7)} ` +
      `${String(report.complete).padStart(9)}   ${report.covered}/${report.required}`,
  );

  if (!report.ok) {
    failed = true;
    const clips = report.missingKeys.length;
    console.error("");
    console.error(
      `audio: ${clips} required clip${clips === 1 ? " is" : "s are"} missing from the manifest or disk ` +
        `across ${report.incompleteUnits.length} of ${report.lessons} lessons.`,
    );
    for (const key of report.missingKeys.slice(0, MAX_KEY_SAMPLES)) {
      console.error(`  ${key}${index.entries[key] ? ` -> ${index.entries[key]} (file missing)` : " (not generated)"}`);
    }
    if (clips > MAX_KEY_SAMPLES) console.error(`  … and ${clips - MAX_KEY_SAMPLES} more`);

    for (const row of report.bands) {
      if (row.incompleteUnits.length === 0) continue;
      console.error(
        `  ${BAND_LABELS[row.band]}: ${row.complete}/${row.lessons} complete — ` +
          `${row.incompleteUnits.join(", ")}`,
      );
    }

    console.error("");
    console.error(
      "Run 'pnpm audio:generate' to fill every band, or " +
        "'pnpm audio:generate --band N' for one band. " +
        "'pnpm audio:report' shows the per-band budget first.",
    );
  }

  if (failed) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(`audio:verify failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
