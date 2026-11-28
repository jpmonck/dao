/**
 * Build the framed tier of the tone golden set.
 *
 * The isolated two-syllable words in `tone-golden.json` are phrase-final, and
 * Mandarin phrase-final position neutralises the last tone: the final T2 of
 * 金额 does not rise and the final T3 of 可爱 falls flat. Grading that syllable
 * against a citation template asks the speaker to produce something they were
 * never asked to produce, which is why word agreement stalled at 23% even after
 * pitch level was kept (see docs/MASTER_PLAN.md §S3b).
 *
 * This set puts the same word **before a fixed carrier**, so its last syllable
 * is phrase-medial and keeps its tone:
 *
 *   金额  ->  金额这个词   (target = syllables 1-2 of 4)
 *
 * `这个词` is chosen because it is grammatical after any noun, needs no comma,
 * and introduces no tone sandhi with the target word's last syllable (T3 before
 * T4 stays half-T3).
 *
 * Build-time only: needs Azure credentials and ffmpeg. The WAVs are committed,
 * so measuring stays hermetic.
 *
 *   pnpm tone:golden:frames            # fill in anything missing
 *   pnpm tone:golden:frames --force    # re-synthesise every clip
 *   pnpm tone:golden:frames --only w-jine,w-tiane
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { azureProvider, voiceFor } from "@/lib/audio/tts";
import { parseGoldenSet, parseFrameGoldenSet, type GoldenItem } from "@/lib/eval/golden";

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
const SOURCE = path.join(ROOT, "tone-golden.json");
const MANIFEST = path.join(ROOT, "tone-golden-frames.json");
const AUDIO_DIR = path.join(ROOT, "audio");
const SAMPLE_RATE = 16_000;

/** The carrier. `{word}` is replaced with the target. */
export const FRAME = "{word}这个词";

function requireFfmpeg(): void {
  const probe = spawnSync("ffmpeg", ["-version"], { stdio: "ignore" });
  if (probe.status !== 0) {
    throw new Error("ffmpeg is required to convert the synthesised clips. Install it (brew install ffmpeg).");
  }
}

function toWav(mp3: Uint8Array, destination: string): void {
  const temp = path.join(os.tmpdir(), `dao-frame-${process.pid}-${Date.now()}.mp3`);
  fs.writeFileSync(temp, mp3);
  try {
    const result = spawnSync(
      "ffmpeg",
      ["-hide_banner", "-loglevel", "error", "-y", "-i", temp, "-ar", String(SAMPLE_RATE), "-ac", "1", "-sample_fmt", "s16", destination],
      { stdio: "inherit" },
    );
    if (result.status !== 0) throw new Error(`ffmpeg failed for ${path.basename(destination)}`);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

/** The framed manifest, derived from the isolated one so the labels cannot drift. */
function frameManifest(source: GoldenItem[]): unknown {
  const words = source.filter((item) => item.tones.length === 2);
  return {
    version: 1,
    description:
      "Two-syllable words placed before a fixed carrier so the last syllable is phrase-medial and keeps its tone. The target is syllables 1-2 of 4; the carrier's tones are not scored.",
    frame: FRAME,
    provenance: {
      kind: "synthetic",
      voice: voiceFor("narrator", "zh"),
      generator: "scripts/build-frame-golden.ts",
      note: "Same items and labels as the two-syllable half of tone-golden.json. Re-synthesised in a carrier because phrase-final position neutralises T2 and T3.",
    },
    items: words.map((item) => ({
      id: item.id.replace(/^w-/, "f-"),
      word: item.text,
      pinyin: item.pinyin,
      tones: item.tones,
      text: FRAME.replace("{word}", item.text),
      audio: `audio/${item.id.replace(/^w-/, "f-")}.wav`,
    })),
  };
}

async function main(): Promise<void> {
  const force = process.argv.includes("--force");
  const onlyIndex = process.argv.indexOf("--only");
  const only = onlyIndex >= 0 && onlyIndex + 1 < process.argv.length ? new Set(process.argv[onlyIndex + 1].split(",")) : null;

  const source = parseGoldenSet(JSON.parse(fs.readFileSync(SOURCE, "utf8")));
  const manifest = frameManifest(source.items);

  if (!fs.existsSync(MANIFEST)) {
    fs.writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
    console.log(`Wrote ${path.relative(process.cwd(), MANIFEST)}`);
  }
  const framed = parseFrameGoldenSet(JSON.parse(fs.readFileSync(MANIFEST, "utf8")));

  const targets = framed.items.filter((item) => !only || only.has(item.id.replace(/^f-/, "w-")));
  const missing = targets.filter(
    (item) => force || !fs.existsSync(path.join(ROOT, item.audio)) || fs.statSync(path.join(ROOT, item.audio)).size === 0,
  );
  if (missing.length === 0) {
    console.log(`All ${targets.length} framed clips are present. Nothing to do.`);
    return;
  }

  requireFfmpeg();
  fs.mkdirSync(AUDIO_DIR, { recursive: true });
  console.log(`Synthesising ${missing.length} of ${framed.items.length} framed clips at ${SAMPLE_RATE} Hz mono.`);

  const provider = azureProvider();
  for (const item of missing) {
    const result = await provider.synthesize({ text: item.text, lang: "zh", voice: voiceFor("narrator", "zh"), format: "mp3" });
    toWav(result.audio, path.join(ROOT, item.audio));
    console.log(`  ${item.id.padEnd(12)} ${item.text}  (${item.tones.join("-")})  ${Math.round(fs.statSync(path.join(ROOT, item.audio)).size / 1024)} KB`);
  }

  console.log(`\nDone. ${framed.items.length} framed items.`);
  console.log("Run `pnpm tone:eval:frames` to score them.");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
