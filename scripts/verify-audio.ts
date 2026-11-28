#!/usr/bin/env node
/**
 * Audio manifest integrity.
 *
 *   pnpm audio:verify
 *
 * Two different questions, deliberately graded differently:
 *
 * - **Drift is an error.** A manifest entry whose bytes are neither on disk nor
 *   reachable at the recorded base means the runtime will hand the player a URL
 *   that 404s. That must fail the build.
 * - **Partial coverage is not.** Generating band 1 before band 9 is a valid
 *   state; the player falls back to browser speech for anything missing. So
 *   coverage is reported, never fatal.
 *
 * When the manifest carries a `base`, the clips live in object storage: checking
 * every URL on each build would be slow and flaky, so a small sample is fetched
 * and the rest is trusted. A same-origin manifest is checked file by file,
 * because that check is free.
 */

import fs from "node:fs";
import path from "node:path";

import { HSK_BANDS } from "@/content/schema";
import { audioIndex, resolveAudioUrl } from "@/lib/audio/manifest";
import { getLessonScript, getUnits } from "@/lib/content/load";

const AUDIO_DIR = path.join(process.cwd(), "public", "audio");
const SAMPLE_SIZE = 5;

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

async function main(): Promise<void> {
  const index = audioIndex();
  const entries = Object.entries(index.entries);

  if (entries.length === 0) {
    console.log("audio: no manifest. Every lesson uses browser speech. Not an error.");
    return;
  }

  // --- Drift -------------------------------------------------------------
  if (index.base) {
    if (!(await sampleReachable(index.base, entries))) {
      process.exitCode = 1;
      return;
    }
  } else {
    const missing = entries.filter(([, pathname]) => !fs.existsSync(fileFor(pathname)));
    if (missing.length > 0) {
      console.error(
        `audio: ${missing.length} manifest entr${missing.length === 1 ? "y" : "ies"} point at missing files.`,
      );
      for (const [key, pathname] of missing.slice(0, 10)) console.error(`  ${key} -> ${pathname}`);
      if (missing.length > 10) console.error(`  … and ${missing.length - 10} more`);
      console.error("Re-run 'pnpm audio:generate' or restore the files before shipping.");
      process.exitCode = 1;
      return;
    }
    console.log("audio: manifest is consistent with disk.");
  }

  // --- Coverage ----------------------------------------------------------
  const rows = HSK_BANDS.map((band) => {
    let lessons = 0;
    let covered = 0;
    let total = 0;
    let whole = 0;
    for (const unit of getUnits()) {
      if (unit.band !== band) continue;
      const built = getLessonScript(unit.id);
      if (!built) continue;
      lessons += 1;
      const attached = Object.keys(built.script.audio ?? {}).length;
      covered += attached;
      total += built.audioKeys.length;
      if (attached === built.audioKeys.length) whole += 1;
    }
    return { band, lessons, whole, covered, total };
  });

  console.log("");
  console.log("band    lessons  complete   keys");
  console.log("----------------------------------------");
  for (const row of rows) {
    const pct = row.total > 0 ? Math.round((row.covered / row.total) * 100) : 0;
    console.log(
      `${String(row.band).padEnd(7)} ${String(row.lessons).padStart(7)} ${String(row.whole).padStart(9)}   ${row.covered}/${row.total} (${pct}%)`,
    );
  }
}

main().catch((error: unknown) => {
  console.error(`audio:verify failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
