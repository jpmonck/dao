/**
 * Generate the synthetic tier of the tone golden set.
 *
 * Build-time only: this needs Azure credentials and ffmpeg. The output — one
 * 16 kHz mono WAV per item — is committed, so `pnpm tone:eval` stays hermetic
 * and can run in CI without either.
 *
 *   pnpm tone:golden            # fill in anything missing
 *   pnpm tone:golden --force    # re-synthesise every clip
 *
 * 16 kHz is enough for F0 in the 60-400 Hz range the tracker searches, and it
 * keeps the committed set to roughly half of what 24 kHz would cost.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { azureProvider, voiceFor } from "@/lib/audio/tts";
import { parseGoldenSet, type GoldenItem } from "@/lib/eval/golden";

for (const name of [".env.local", ".env"]) {
  const file = path.join(process.cwd(), name);
  if (!fs.existsSync(file)) continue;
  try {
    process.loadEnvFile(file);
    break;
  } catch {
    // Fall back to the ambient environment.
  }
}

const ROOT = path.join(process.cwd(), "content", "eval");
const MANIFEST = path.join(ROOT, "tone-golden.json");
const AUDIO_DIR = path.join(ROOT, "audio");
const SAMPLE_RATE = 16_000;

function requireFfmpeg(): void {
  const probe = spawnSync("ffmpeg", ["-version"], { stdio: "ignore" });
  if (probe.status !== 0) {
    throw new Error(
      "ffmpeg is required to convert the synthesised clips to WAV. Install it (brew install ffmpeg) and re-run.",
    );
  }
}

function toWav(mp3: Uint8Array, destination: string): void {
  const temp = path.join(os.tmpdir(), `dao-tone-${process.pid}-${Date.now()}.mp3`);
  fs.writeFileSync(temp, mp3);
  try {
    const result = spawnSync(
      "ffmpeg",
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-i",
        temp,
        "-ar",
        String(SAMPLE_RATE),
        "-ac",
        "1",
        "-sample_fmt",
        "s16",
        destination,
      ],
      { stdio: "inherit" },
    );
    if (result.status !== 0) throw new Error(`ffmpeg failed for ${path.basename(destination)}`);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

async function synthesise(item: GoldenItem): Promise<void> {
  const destination = path.join(ROOT, item.audio);
  const result = await azureProvider().synthesize({
    text: item.text,
    lang: "zh",
    voice: voiceFor("narrator", "zh"),
    format: "mp3",
  });
  toWav(result.audio, destination);
  const bytes = fs.statSync(destination).size;
  console.log(`  ${item.id.padEnd(8)} ${item.text} ${item.pinyin.padEnd(6)} ${item.tones[0]}  ${Math.round(bytes / 1024)} KB`);
}

async function main(): Promise<void> {
  const force = process.argv.includes("--force");
  const raw = fs.readFileSync(MANIFEST, "utf8");
  const set = parseGoldenSet(JSON.parse(raw));
  const synthetic = set.items.filter((item) => item.tier === "synthetic");

  fs.mkdirSync(AUDIO_DIR, { recursive: true });

  const missing = synthetic.filter((item) => force || !fs.existsSync(path.join(ROOT, item.audio)));
  if (missing.length === 0) {
    console.log(`All ${synthetic.length} synthetic clips are present. Nothing to do.`);
    return;
  }

  requireFfmpeg();
  console.log(`Synthesising ${missing.length} of ${synthetic.length} clips at ${SAMPLE_RATE} Hz mono.`);

  for (const item of missing) {
    await synthesise(item);
  }

  console.log(`\nDone. ${synthetic.length} synthetic items, ${set.items.length - synthetic.length} human.`);
  console.log("Run `pnpm tone:eval` to score them.");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
