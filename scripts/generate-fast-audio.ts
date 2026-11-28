#!/usr/bin/env node
/**
 * Audio for the syllable-counting measurement (`sound.fast-speech`).
 *
 *   pnpm audio:fast [--dry-run] [--force]
 *
 * `content/listening/fast.json` holds each item as six spoken segments. This
 * script synthesises one file per segment at rate 1 — natural, not slowed, which
 * is the whole point — and records duration and byte size in
 * `content/generated/fast-audio.json`.
 *
 * One file per segment rather than one per item: the listener has to count
 * syllables, and a single thirty-second file would mean scrubbing back to a
 * boundary they cannot hear yet. Six files is six chances to listen again, without
 * ever handing over a transcript.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { pickProvider, voiceFor } from "@/lib/audio/tts";

/** Scripts do not get Next's automatic .env loading. */
for (const name of [".env.local", ".env"]) {
  const file = path.join(process.cwd(), name);
  if (!fs.existsSync(file)) continue;
  try {
    process.loadEnvFile(file);
    break;
  } catch {
    // A malformed file is not fatal here: the provider check below reports it.
  }
}

const ROOT = process.cwd();
const SOURCE = path.join(ROOT, "content", "listening", "fast.json");
const OUT_DIR = path.join(ROOT, "public", "audio", "fast");
const MANIFEST = path.join(ROOT, "content", "generated", "fast-audio.json");

function secondsOf(file: string): number | null {
  try {
    const out = execFileSync("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "default=noprint_wrappers=1:nokey=1",
      file,
    ]);
    const value = Number(out.toString().trim());
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

interface Item {
  id: string;
  title: string;
  segments: string[];
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has("--dry-run");
  const force = args.has("--force");

  const parsed = JSON.parse(fs.readFileSync(SOURCE, "utf8")) as { items?: unknown };
  const items = (parsed.items ?? []) as Item[];
  if (!Array.isArray(items) || items.length === 0) throw new Error(`${SOURCE} has no items`);

  const provider = pickProvider();
  const voice = voiceFor("tutor", "zh");
  const rate = 1;

  console.log(`${items.length} items · provider ${provider.name} · voice ${voice} · rate ${rate}`);
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const entries: Array<Record<string, unknown>> = [];

  for (const item of items) {
    for (const [index, segment] of item.segments.entries()) {
      const id = `${item.id}-${index + 1}`;
      const file = `fast/${id}.mp3`;
      const target = path.join(ROOT, "public", "audio", file);
      const exists = fs.existsSync(target) && fs.statSync(target).size > 0;

      if (exists && !force) {
        entries.push({
          id,
          itemId: item.id,
          segment: index + 1,
          file,
          bytes: fs.statSync(target).size,
          seconds: secondsOf(target),
        });
        console.log(`skip ${id}`);
        continue;
      }

      if (dryRun) {
        console.log(`would synthesise ${id}: ${segment}`);
        continue;
      }

      const result = await provider.synthesize({ text: segment, lang: "zh", voice, rate, format: "mp3" });
      fs.writeFileSync(target, result.audio);
      entries.push({
        id,
        itemId: item.id,
        segment: index + 1,
        file,
        bytes: result.audio.byteLength,
        seconds: secondsOf(target),
        voice,
        rate,
      });
      console.log(`wrote ${file} (${result.audio.byteLength} bytes)`);
    }
  }

  if (dryRun) return;

  fs.writeFileSync(
    MANIFEST,
    `${JSON.stringify(
      { generatedAt: new Date().toISOString(), provider: provider.name, voice, rate, entries },
      null,
      2,
    )}\n`,
  );
  console.log(`manifest: ${path.relative(ROOT, MANIFEST)} (${entries.length} segments)`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
