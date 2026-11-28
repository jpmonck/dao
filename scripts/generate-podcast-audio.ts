#!/usr/bin/env node
/**
 * Audio for the podcast conversation.
 *
 *   pnpm audio:podcast [--dry-run] [--force]
 *
 * `content/listening/podcast.json` is the source of truth: a two-person
 * conversation with each turn attributed to a speaker. This script synthesises
 * every turn separately — one voice per speaker, natural rate — and concatenates
 * them into a single file per conversation with a short gap between turns.
 *
 * One file per conversation rather than one per turn, because the drill is
 * "follow a conversation": a player that offers each line separately is a
 * sentence drill, and it hands the listener the turn boundaries that make fast
 * speech hard. The turns stay in the manifest so the transcript can be checked
 * against what was actually recorded.
 *
 * The two voices are the app's existing narrator (male) and tutor (female) so the
 * listener meets nothing new, and so the speakers are trivially distinguishable.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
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
const SOURCE = path.join(ROOT, "content", "listening", "podcast.json");
const OUT_DIR = path.join(ROOT, "public", "audio", "podcast");
const MANIFEST = path.join(ROOT, "content", "generated", "podcast-audio.json");

/** Silence between turns: long enough to hear the change of speaker. */
const GAP_SECONDS = 0.45;

interface Turn {
  speaker: "A" | "B";
  hanzi: string;
}

interface Conversation {
  id: string;
  title: string;
  turns: Turn[];
}

function ffprobeSeconds(file: string): number {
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
  return Number.isFinite(value) ? value : 0;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has("--dry-run");
  const force = args.has("--force");

  const parsed = JSON.parse(fs.readFileSync(SOURCE, "utf8")) as { conversations?: unknown };
  const conversations = (parsed.conversations ?? []) as Conversation[];
  if (!Array.isArray(conversations) || conversations.length === 0) {
    throw new Error(`${SOURCE} has no conversations`);
  }

  const provider = pickProvider();
  const voices: Record<Turn["speaker"], string> = {
    A: voiceFor("narrator", "zh"),
    B: voiceFor("tutor", "zh"),
  };
  const rate = 1;

  console.log(
    `${conversations.length} conversations · provider ${provider.name} · voices ${voices.A} / ${voices.B} · rate ${rate}`,
  );

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const entries: Array<Record<string, unknown>> = [];

  for (const conversation of conversations) {
    const file = `podcast/${conversation.id}.mp3`;
    const target = path.join(ROOT, "public", "audio", file);
    const exists = fs.existsSync(target) && fs.statSync(target).size > 0;

    if (exists && !force) {
      entries.push({
        id: conversation.id,
        title: conversation.title,
        file,
        bytes: fs.statSync(target).size,
        seconds: ffprobeSeconds(target),
        turns: conversation.turns.length,
      });
      console.log(`skip ${conversation.id} (already recorded, ${ffprobeSeconds(target).toFixed(1)}s)`);
      continue;
    }

    if (dryRun) {
      console.log(`would synthesise ${conversation.id} (${conversation.turns.length} turns)`);
      continue;
    }

    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), `${conversation.id}-`));
    const parts: string[] = [];
    const silence = path.join(scratch, "gap.mp3");
    execFileSync("ffmpeg", [
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      `anullsrc=r=24000:cl=mono`,
      "-t",
      String(GAP_SECONDS),
      "-q:a",
      "9",
      silence,
    ]);

    for (const [index, turn] of conversation.turns.entries()) {
      const result = await provider.synthesize({
        text: turn.hanzi,
        lang: "zh",
        voice: voices[turn.speaker],
        rate,
        format: "mp3",
      });
      const part = path.join(scratch, `${String(index).padStart(3, "0")}.mp3`);
      fs.writeFileSync(part, result.audio);
      parts.push(part);
      if (index < conversation.turns.length - 1) parts.push(silence);
    }

    const list = path.join(scratch, "list.txt");
    fs.writeFileSync(list, parts.map((part) => `file '${part}'`).join("\n"));
    execFileSync("ffmpeg", [
      "-v",
      "error",
      "-y",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      list,
      "-c:a",
      "libmp3lame",
      "-q:a",
      "4",
      target,
    ]);

    const seconds = ffprobeSeconds(target);
    entries.push({
      id: conversation.id,
      title: conversation.title,
      file,
      bytes: fs.statSync(target).size,
      seconds,
      turns: conversation.turns.length,
      voices,
    });
    console.log(`wrote ${file} (${seconds.toFixed(1)}s, ${conversation.turns.length} turns)`);
    fs.rmSync(scratch, { recursive: true, force: true });
  }

  if (dryRun) return;

  fs.writeFileSync(
    MANIFEST,
    `${JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        provider: provider.name,
        rate,
        gapSeconds: GAP_SECONDS,
        entries,
      },
      null,
      2,
    )}\n`,
  );
  console.log(`manifest: ${path.relative(ROOT, MANIFEST)} (${entries.length} entries)`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
