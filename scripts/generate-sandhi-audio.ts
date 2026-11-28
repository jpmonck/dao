#!/usr/bin/env node
/**
 * Audio for the connected-speech tone transcription.
 *
 *   pnpm audio:sandhi [--dry-run] [--force]
 *
 * `content/listening/sandhi.json` is the source of truth: twelve eight-syllable
 * phrases with their surface tones written out. This script synthesises one file
 * per phrase at natural rate (rate 1) and records it in
 * `content/generated/sandhi-audio.json`, so the drill can refuse to ask a
 * question it has no audio for.
 *
 * The voice is the `tutor` role, not `narrator`: the tutor voice is the one the
 * tone drills already use for Mandarin, and a measurement should not introduce a
 * voice the rest of the app has not been heard in.
 *
 * Deliberately not content-addressed by the audio-key scheme: these files are
 * keyed by phrase id, because the drill names the file and a hash would only make
 * the URL unreadable.
 */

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
const SOURCE = path.join(ROOT, "content", "listening", "sandhi.json");
const OUT_DIR = path.join(ROOT, "public", "audio", "sandhi");
const MANIFEST = path.join(ROOT, "content", "generated", "sandhi-audio.json");

/**
 * The news bulletins use the same script with a different source and voice role.
 * `pnpm audio:news` passes `--kind news`; everything else is identical, because
 * the two pipelines differ only in which file they read and where they write.
 */
const KIND = process.argv.includes("--kind")
  ? process.argv[process.argv.indexOf("--kind") + 1]
  : "sandhi";
const NEWS = KIND === "news";
const NEWS_SOURCE = path.join(ROOT, "content", "listening", "news-broadcast.json");
const NEWS_OUT_DIR = path.join(ROOT, "public", "audio", "news");
const NEWS_MANIFEST = path.join(ROOT, "content", "generated", "news-audio.json");

interface Phrase {
  id: string;
  hanzi: string;
  syllables: string[];
  tones: number[];
  gloss: string;
}

interface ManifestEntry {
  id: string;
  hanzi: string;
  file: string;
  bytes: number;
  voice: string;
  rate: number;
}

const args = new Set(process.argv.slice(2));
const dryRun = args.has("--dry-run");
const force = args.has("--force");

function readPhrases(): Phrase[] {
  const file = NEWS ? NEWS_SOURCE : SOURCE;
  const key = NEWS ? "broadcasts" : "phrases";
  const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
  const rows = parsed[key];
  if (!Array.isArray(rows)) throw new Error(`${file} has no ${key}`);
  return rows as Phrase[];
}

async function main() {
  const phrases = readPhrases();
  const provider = pickProvider();
  const voice = voiceFor(NEWS ? "narrator" : "tutor", "zh");
  const rate = 1;
  const outDir = NEWS ? NEWS_OUT_DIR : OUT_DIR;
  const manifest = NEWS ? NEWS_MANIFEST : MANIFEST;
  const folder = NEWS ? "news" : "sandhi";

  console.log(
    `${phrases.length} ${NEWS ? "broadcasts" : "phrases"} · provider ${provider.name} · voice ${voice} · rate ${rate}`,
  );

  fs.mkdirSync(outDir, { recursive: true });

  const entries: ManifestEntry[] = [];
  for (const phrase of phrases) {
    const file = `${folder}/${phrase.id}.mp3`;
    const target = path.join(ROOT, "public", "audio", file);
    const exists = fs.existsSync(target) && fs.statSync(target).size > 0;

    if (exists && !force) {
      entries.push({
        id: phrase.id,
        hanzi: phrase.hanzi,
        file,
        bytes: fs.statSync(target).size,
        voice,
        rate,
      });
      console.log(`skip ${phrase.id} (already recorded, ${fs.statSync(target).size} bytes)`);
      continue;
    }

    if (dryRun) {
      console.log(`would synthesise ${phrase.id}: ${phrase.hanzi}`);
      continue;
    }

    const result = await provider.synthesize({
      text: phrase.hanzi,
      lang: "zh",
      voice,
      rate,
      format: "mp3",
    });
    fs.writeFileSync(target, result.audio);
    entries.push({
      id: phrase.id,
      hanzi: phrase.hanzi,
      file,
      bytes: result.audio.byteLength,
      voice,
      rate,
    });
    console.log(`wrote ${file} (${result.audio.byteLength} bytes)`);
  }

  if (dryRun) return;

  fs.writeFileSync(
    manifest,
    `${JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        provider: provider.name,
        voice,
        rate,
        entries,
      },
      null,
      2,
    )}\n`,
  );
  console.log(`manifest: ${path.relative(ROOT, manifest)} (${entries.length} entries)`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
