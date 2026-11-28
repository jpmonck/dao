#!/usr/bin/env node
/**
 * Upload generated clips to object storage.
 *
 *   pnpm audio:upload [--band N] [--dry-run] [--concurrency 8] [--force]
 *
 * Bands 1–3 ship inside the repository because they are small and every deploy
 * needs them. Bands 4–9 do not: they are another ~50 MB of content-addressed
 * binaries, so every future voice change would add that much to git history
 * forever. They go to Vercel Blob instead.
 *
 * The manifest stays the single source of truth. Each entry keeps the relative
 * path it always had, and one extra field records the public origin:
 *
 *   { "base": "https://<store>.public.blob.vercel-storage.com", "entries": … }
 *
 * The runtime prefixes `base` when it resolves a clip, so nothing here needs a
 * Next.js environment variable and a stale one cannot point at the wrong store.
 *
 * Uploading is idempotent: the path is the content hash, so a file that is
 * already present is skipped unless --force is given.
 */

import fs from "node:fs";
import path from "node:path";

import { put } from "@vercel/blob";
import type { HskBand } from "@/content/schema";

import { parseAudioManifest, safeAudioUrl, safeBase } from "@/lib/audio/manifest";

const ROOT = process.cwd();
const AUDIO_DIR = path.join(ROOT, "public", "audio");
const MANIFEST_PATH = path.join(ROOT, "content", "generated", "audio-manifest.json");

const HELP = `Upload generated audio to Vercel Blob

  pnpm audio:upload [options]

Options
  --band N          Only the clips used by lessons in band N
  --dry-run         Print what would be uploaded; no network
  --concurrency N   Parallel uploads (default 8)
  --force           Re-upload files that already exist
  --help            This text

Requires BLOB_READ_WRITE_TOKEN. The public origin is written back into the
manifest's "base" field, which is what the runtime prefixes.
`;

interface Options {
  band?: HskBand;
  dryRun: boolean;
  concurrency: number;
  force: boolean;
  help: boolean;
}

function parseArgs(argv: string[]): Options {
  const options: Options = { dryRun: false, concurrency: 8, force: false, help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    switch (token) {
      case "--band": {
        const value = Number(argv[index + 1]);
        index += 1;
        if (!Number.isInteger(value) || value < 1 || value > 7) {
          throw new Error("--band takes 1–6 or 7 (for HSK 7–9).");
        }
        options.band = value as HskBand;
        break;
      }
      case "--concurrency": {
        const value = Number(argv[index + 1]);
        index += 1;
        if (!Number.isInteger(value) || value < 1 || value > 32) {
          throw new Error("--concurrency takes 1–32.");
        }
        options.concurrency = value;
        break;
      }
      case "--dry-run":
        options.dryRun = true;
        break;
      case "--force":
        options.force = true;
        break;
      case "--help":
      case "-h":
        options.help = true;
        break;
      default:
        throw new Error(`Unknown option "${token}". Use --help for usage.`);
    }
  }
  return options;
}

/** Scripts do not get Next's automatic .env loading. */
function loadDotEnv(): void {
  for (const name of [".env.local", ".env"]) {
    const file = path.join(ROOT, name);
    if (!fs.existsSync(file)) continue;
    try {
      process.loadEnvFile(file);
      return;
    } catch {
      // Older Node or a malformed file: fall back to the ambient environment.
    }
  }
}

interface ManifestFile {
  generatedAt?: unknown;
  provider?: unknown;
  base?: unknown;
  entries?: Record<string, { lang?: unknown; text?: unknown; file?: unknown; [key: string]: unknown }>;
}

function readManifest(): ManifestFile {
  if (!fs.existsSync(MANIFEST_PATH)) {
    throw new Error("No manifest. Run 'pnpm audio:generate' first.");
  }
  return JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8")) as ManifestFile;
}

function isFile(p: string): boolean {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(HELP);
    return;
  }
  loadDotEnv();

  const manifest = readManifest();
  const index = parseAudioManifest(JSON.stringify(manifest));
  const allKeys = Object.keys(index.entries);

  // Restrict to the keys a band's lessons actually use, when asked. This keeps
  // a partial upload honest: uploading "band 4" cannot quietly skip a shared
  // clip that band 4 also needs, because the key list comes from the lessons.
  let keys = allKeys;
  if (options.band !== undefined) {
    const { getLessonScript, getUnits } = await import("@/lib/content/load");
    const wanted = new Set<string>();
    for (const unit of getUnits()) {
      if (unit.band !== options.band) continue;
      const built = getLessonScript(unit.id);
      for (const key of built?.audioKeys ?? []) wanted.add(key);
    }
    keys = allKeys.filter((key) => wanted.has(key));
  }

  const uploads = keys
    .map((key) => {
      const pathname = index.entries[key];
      const file = path.join(AUDIO_DIR, pathname.replace(/^\/audio\//, ""));
      return { key, pathname, file };
    })
    .filter((item) => safeAudioUrl(item.pathname) !== null);

  const present = uploads.filter((item) => isFile(item.file));
  const missing = uploads.filter((item) => !isFile(item.file));

  const bytes = present.reduce((sum, item) => sum + fs.statSync(item.file).size, 0);

  console.log("Audio upload");
  console.log(`  keys:          ${uploads.length}${options.band ? ` (band ${options.band})` : ""}`);
  console.log(`  on disk:       ${present.length}`);
  console.log(`  missing:       ${missing.length}`);
  console.log(`  size:          ${(bytes / 1048576).toFixed(1)} MB`);
  console.log(`  existing base: ${index.base || "(none — same origin)"}`);

  if (missing.length > 0) {
    // A key the lessons need with no file is drift, and the runtime would serve
    // a URL that 404s. Refuse rather than upload a partial set.
    console.error(`\n${missing.length} key(s) have no file on disk. Run 'pnpm audio:generate' first.`);
    for (const item of missing.slice(0, 10)) console.error(`  ${item.key} -> ${item.pathname}`);
    process.exitCode = 1;
    return;
  }

  if (options.dryRun) {
    console.log("\nDry run: nothing was uploaded and no network calls were made.");
    return;
  }

  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) {
    console.error(
      "\nBLOB_READ_WRITE_TOKEN is not set. Create a Blob store in Vercel, copy the token into .env.local, then re-run.",
    );
    process.exitCode = 1;
    return;
  }

  let done = 0;
  let failed = 0;
  let origin = "";

  async function uploadOne(item: { pathname: string; file: string }): Promise<void> {
    const pathname = item.pathname.replace(/^\/audio\//, "");
    try {
      const result = await put(pathname, fs.readFileSync(item.file), {
        access: "public",
        token,
        contentType: "audio/mpeg",
        // Content-addressed: the name is the hash, so an existing file is the
        // same bytes. Re-uploading would only burn bandwidth.
        allowOverwrite: options.force,
        addRandomSuffix: false,
      });
      if (!origin) {
        const parsed = new URL(result.url);
        origin = safeBase(parsed.origin);
      }
      done += 1;
    } catch (error) {
      failed += 1;
      const message = error instanceof Error ? error.message : String(error);
      console.error(`\n  failed ${pathname}: ${message.slice(0, 200)}`);
    }
    if ((done + failed) % 50 === 0) {
      console.log(`  [${done + failed}/${present.length}] uploaded ${done} · failed ${failed}`);
    }
  }

  // A small worker pool: large enough to use the link, small enough to avoid
  // tripping a rate limit.
  let cursor = 0;
  const workers = Array.from({ length: Math.min(options.concurrency, present.length) }, async () => {
    while (cursor < present.length) {
      const item = present[cursor];
      cursor += 1;
      await uploadOne(item);
    }
  });
  await Promise.all(workers);

  if (failed > 0) {
    console.error(`\n${failed} upload(s) failed. The manifest was not changed.`);
    process.exitCode = 1;
    return;
  }

  if (origin) {
    // Only now, after every file landed, does the manifest start pointing at
    // the store.
    const next: ManifestFile = { ...manifest, base: origin };
    fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(next, null, 2)}\n`);
  }

  console.log(`\nUploaded ${done} clip(s). Manifest base: ${origin || "(unchanged)"}`);
  console.log("Commit content/generated/audio-manifest.json so the runtime sees the new base.");
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`audio:upload failed: ${message}`);
  process.exitCode = 1;
});
