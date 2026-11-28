/**
 * Accept human recordings into the golden set, or refuse them with a reason.
 *
 *   pnpm tone:ingest ~/recordings --speaker spk-01 --kind native --consent
 *   pnpm tone:ingest ~/recordings --speaker spk-01 --consent --take b
 *
 * Every file is converted to 16 kHz mono, audited, and either written to
 * `content/eval/audio/h-<id>.wav` or rejected. Rejected takes are listed with
 * the reason and simply do not appear in the manifest, so a half-recorded set is
 * a smaller set rather than a wrong one.
 *
 * The manifest this writes is `tone-golden-human.json` — separate from
 * `tone-golden.json` on purpose. The synthetic tier is deterministic and its
 * agreement is ratcheted in CI; a human tier that quietly joined it would move
 * the floor every time somebody recorded a word. They are compared by
 * `pnpm tone:eval:human`, never pooled.
 *
 * Build-time only: needs ffmpeg. The audio it writes is committed, so every
 * evaluation stays hermetic.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { parseGoldenSet, type GoldenItem, type GoldenSet, type GoldenSpeaker } from "@/lib/eval/golden";
import { auditTake, humanAudioPath, humanItemId, takeIndexFromName } from "@/lib/eval/recording";
import { decodeWavToMonoFloat32 } from "@/lib/pronunciation/tone-scorer";

const ROOT = path.join(process.cwd(), "content", "eval");
const MANIFEST = path.join(ROOT, "tone-golden.json");
const HUMAN_MANIFEST = path.join(ROOT, "tone-golden-human.json");
const SAMPLE_RATE = 16_000;

function flag(name: string): string | null {
  const index = process.argv.indexOf(`--${name}`);
  if (index < 0) return null;
  const value = process.argv[index + 1];
  return value && !value.startsWith("--") ? value : "";
}

function requireFfmpeg(): void {
  const probe = spawnSync("ffmpeg", ["-version"], { stdio: "ignore" });
  if (probe.status !== 0) {
    throw new Error("ffmpeg is required to convert recordings. Install it (brew install ffmpeg).");
  }
}

function toWav(source: string, destination: string): boolean {
  const result = spawnSync(
    "ffmpeg",
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-i",
      source,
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
  return result.status === 0;
}

interface Candidate {
  file: string;
  take: number;
  suffix: string;
}

/** `007b.m4a` is take 7, second attempt. */
function parseCandidate(file: string, itemIds: ReadonlyArray<string>): Candidate | null {
  const take = takeIndexFromName(file, itemIds);
  if (take === null) return null;
  const stem = file.replace(/\.[^.]+$/, "").trim().toLowerCase();
  const direct = itemIds.some((id) => id.toLowerCase() === stem);
  const suffix = direct ? "" : (/([a-z])$/.exec(stem)?.[1] ?? "");
  return { file, take, suffix };
}

function main(): void {
  const directory = process.argv[2];
  if (!directory || directory.startsWith("--")) {
    throw new Error("Usage: pnpm tone:ingest <directory> --speaker <id> --consent [--kind native] [--take b]");
  }
  if (!fs.existsSync(directory) || !fs.statSync(directory).isDirectory()) {
    throw new Error(`Not a directory: ${directory}`);
  }

  const speakerId = flag("speaker");
  if (!speakerId) throw new Error("--speaker is required and must be pseudonymous (not a name or email).");
  if (!process.argv.includes("--consent")) {
    throw new Error(
      "Refusing to ingest without --consent. A voice recording is not a corpus until the speaker agreed " +
        "to it being one; pass --consent only after they have.",
    );
  }
  const kind = (flag("kind") ?? "native") as GoldenSpeaker["kind"];
  if (!["native", "teacher", "learner"].includes(kind)) {
    throw new Error(`--kind must be native, teacher or learner (got ${kind})`);
  }
  const locale = flag("locale") ?? undefined;
  const preferredTake = flag("take") ?? "";

  const set = parseGoldenSet(JSON.parse(fs.readFileSync(MANIFEST, "utf8")));
  const itemIds = set.items.map((item) => item.id);

  const files = fs
    .readdirSync(directory)
    .filter((file) => /\.(wav|mp3|m4a|aac|ogg|flac|webm)$/i.test(file))
    .sort();
  if (files.length === 0) throw new Error(`No audio files in ${directory}`);

  const byTake = new Map<number, Candidate[]>();
  const unmatched: string[] = [];
  for (const file of files) {
    const candidate = parseCandidate(file, itemIds);
    if (!candidate) {
      unmatched.push(file);
      continue;
    }
    byTake.set(candidate.take, [...(byTake.get(candidate.take) ?? []), candidate]);
  }

  requireFfmpeg();

  const speaker: GoldenSpeaker = { id: speakerId, consent: true, kind, ...(locale ? { locale } : {}) };
  const accepted: GoldenItem[] = [];
  const rejected: Array<{ file: string; issues: string[] }> = [];

  for (const [take, candidates] of [...byTake.entries()].sort((a, b) => a[0] - b[0])) {
    const item = set.items[take - 1];
    if (!item) continue;

    // Prefer the requested suffix, then an unsuffixed file, then `a`, then the
    // first alphabetically. Whatever is used is printed, so nothing is silent.
    const chosen =
      candidates.find((candidate) => preferredTake && candidate.suffix === preferredTake) ??
      candidates.find((candidate) => candidate.suffix === "") ??
      candidates.find((candidate) => candidate.suffix === "a") ??
      candidates[0]!;
    if (candidates.length > 1) {
      const others = candidates.filter((candidate) => candidate !== chosen).map((candidate) => candidate.file);
      console.log(`  take ${take}: using ${chosen.file} (also saw ${others.join(", ")})`);
    }

    const destination = path.join(ROOT, humanAudioPath(item.id));
    const temporary = path.join(os.tmpdir(), `dao-ingest-${process.pid}-${take}.wav`);
    if (!toWav(path.join(directory, chosen.file), temporary)) {
      rejected.push({ file: chosen.file, issues: ["ffmpeg could not decode it"] });
      continue;
    }
    const decoded = decodeWavToMonoFloat32(fs.readFileSync(temporary));
    if (!decoded) {
      fs.rmSync(temporary, { force: true });
      rejected.push({ file: chosen.file, issues: ["converted audio could not be read"] });
      continue;
    }

    const audit = auditTake(decoded.samples, decoded.sampleRate, item);
    const label = `${item.id.padEnd(10)} ${item.text.padEnd(4)} ${item.pinyin.padEnd(8)}`;
    if (audit.issues.length > 0) {
      fs.rmSync(temporary, { force: true });
      rejected.push({ file: chosen.file, issues: audit.issues });
      console.log(`  REJECT ${label} ${chosen.file} — ${audit.issues.join("; ")}`);
      continue;
    }

    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(temporary, destination);
    fs.rmSync(temporary, { force: true });
    accepted.push({
      ...item,
      id: humanItemId(item.id),
      tier: "human",
      speaker,
      audio: humanAudioPath(item.id),
    });
    const boundary = audit.boundaryConfidence === null ? "" : ` · boundaries ${audit.boundaryConfidence.toFixed(2)}`;
    console.log(
      `  ok     ${label} ${audit.durationS.toFixed(2)} s · peak ${audit.peak.toFixed(2)} · ` +
        `${audit.voicedFrames} voiced frames${boundary}`,
    );
  }

  if (unmatched.length > 0) {
    console.log(`\n${unmatched.length} file(s) matched no take number and were ignored:`);
    for (const file of unmatched.slice(0, 20)) console.log(`  ${file}`);
  }

  const manifest: GoldenSet = {
    version: 1,
    description:
      "Human recordings of the tone golden set. Never pooled with the synthetic tier: this is the " +
      "number that describes real voices, and it cannot be manufactured.",
    provenance: {
      kind: "human",
      note:
        `Recorded from ${speakerId} (${kind}). Consent recorded at ingest time; the audio is committed ` +
        `so evaluation stays hermetic.`,
    },
    items: accepted,
  };
  fs.writeFileSync(HUMAN_MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);

  console.log(`\n${accepted.length} accepted of ${set.items.length} items, ${rejected.length} rejected.`);
  console.log(`Manifest: ${path.relative(process.cwd(), HUMAN_MANIFEST)}`);
  if (accepted.length > 0) console.log("Next: `pnpm tone:eval:human`.");
  if (rejected.length > 0) {
    console.log("Re-record these:");
    for (const entry of rejected) console.log(`  ${entry.file} — ${entry.issues.join("; ")}`);
    process.exitCode = 1;
  }
}

try {
  main();
} catch (error) {
  // The messages here are instructions, not stack traces: whoever runs this is
  // holding a microphone, not debugging the script.
  console.error(`\n${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
