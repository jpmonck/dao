#!/usr/bin/env node
/**
 * Audio manifest integrity.
 *
 *   pnpm audio:verify
 *
 * Two different questions, deliberately graded differently:
 *
 * - **Drift is an error.** A manifest entry whose file is not on disk means the
 *   runtime will hand the player a URL that 404s. That must fail the build.
 * - **Partial coverage is not.** Generating band 1 before band 9 is a valid
 *   state; the player falls back to browser speech for anything missing. So
 *   coverage is reported, never fatal.
 */

import fs from "node:fs";
import path from "node:path";

import { getLessonScript, getUnits } from "@/lib/content/load";
import { HSK_BANDS } from "@/content/schema";
import { audioManifest } from "@/lib/audio/manifest";

const ROOT = process.cwd();
const AUDIO_DIR = path.join(ROOT, "public", "audio");

function fileFor(url: string): string {
  return path.join(AUDIO_DIR, url.replace(/^\/audio\//, ""));
}

const manifest = audioManifest();
const entries = Object.entries(manifest);

if (entries.length === 0) {
  console.log("audio: no manifest. Every lesson uses browser speech. Not an error.");
  process.exit(0);
}

// --- Drift ---------------------------------------------------------------
const missing = entries.filter(([, url]) => !fs.existsSync(fileFor(url)));
if (missing.length > 0) {
  console.error(`audio: ${missing.length} manifest entr${missing.length === 1 ? "y" : "ies"} point at missing files.`);
  for (const [key, url] of missing.slice(0, 10)) console.error(`  ${key} -> ${url}`);
  if (missing.length > 10) console.error(`  … and ${missing.length - 10} more`);
  console.error("Re-run 'pnpm audio:generate' or restore the files before shipping.");
  process.exit(1);
}

// --- Coverage ------------------------------------------------------------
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

console.log("audio: manifest is consistent with disk.");
console.log("");
console.log("band    lessons  complete   keys");
console.log("----------------------------------------");
for (const row of rows) {
  const pct = row.total > 0 ? Math.round((row.covered / row.total) * 100) : 0;
  console.log(
    `${String(row.band).padEnd(7)} ${String(row.lessons).padStart(7)} ${String(row.whole).padStart(9)}   ${row.covered}/${row.total} (${pct}%)`,
  );
}
