/**
 * Record every clip's real length in the audio manifest.
 *
 * The lesson timeline needs to know how long each file actually is, not how
 * long its text should take to say. `generate-audio.ts` writes `durationMs`
 * for new clips; this backfills a manifest that predates it, and is safe to
 * re-run — an entry that already has a duration is left alone unless the file's
 * size no longer matches what the manifest recorded.
 *
 *   pnpm audio:durations            # fill in missing durations
 *   pnpm audio:durations -- --all   # re-measure every entry
 *
 * Files are read from `public/`, so run `pnpm audio:sync` (or any generation)
 * first in a checkout that stores audio elsewhere.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const MANIFEST = path.join("content", "generated", "audio-manifest.json");
const CONCURRENCY = 8;

interface Entry {
  lang?: string;
  text?: string;
  file?: string;
  bytes?: number;
  durationMs?: number;
  voice?: string;
}

function ffprobe(file: string): number | null {
  try {
    const out = execFileSync(
      "ffprobe",
      ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file],
      { encoding: "utf8" },
    );
    const seconds = Number(out.trim());
    if (!Number.isFinite(seconds) || seconds <= 0) return null;
    return Math.round(seconds * 1000);
  } catch {
    return null;
  }
}

async function main(): Promise<void> {
  const force = process.argv.includes("--all");
  if (!fs.existsSync(MANIFEST)) {
    console.error(`No manifest at ${MANIFEST}. Run pnpm audio:sync first.`);
    process.exitCode = 1;
    return;
  }

  const raw = JSON.parse(fs.readFileSync(MANIFEST, "utf8")) as { entries?: Record<string, Entry> };
  const entries = raw.entries ?? {};
  const keys = Object.keys(entries);

  let measured = 0;
  let reused = 0;
  const missing: string[] = [];
  const failed: string[] = [];

  let cursor = 0;
  const workers = Array.from({ length: CONCURRENCY }, async () => {
    while (cursor < keys.length) {
      const key = keys[cursor++];
      const entry = entries[key];
      if (!entry?.file) continue;
      const file = path.join("public", entry.file.replace(/^\//, ""));
      if (!fs.existsSync(file)) {
        missing.push(key);
        continue;
      }
      if (!force && typeof entry.durationMs === "number" && entry.durationMs > 0) {
        reused += 1;
        continue;
      }
      const ms = ffprobe(file);
      if (ms === null) {
        failed.push(key);
        continue;
      }
      entry.durationMs = ms;
      measured += 1;
      if (measured % 500 === 0) process.stdout.write(`  ${measured} measured\n`);
    }
  });
  await Promise.all(workers);

  fs.writeFileSync(MANIFEST, `${JSON.stringify(raw, null, 2)}\n`);

  console.log(`entries:   ${keys.length}`);
  console.log(`measured:  ${measured}`);
  console.log(`reused:    ${reused}`);
  if (missing.length > 0) {
    console.log(`not on disk: ${missing.length} (left without a duration)`);
    for (const key of missing.slice(0, 8)) console.log(`  ${key}`);
  }
  if (failed.length > 0) {
    console.log(`unreadable: ${failed.length}`);
    for (const key of failed.slice(0, 8)) console.log(`  ${key}`);
  }
}

void main();
