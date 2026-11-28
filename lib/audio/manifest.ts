/**
 * Runtime audio manifest.
 *
 * `scripts/generate-audio.ts` writes one file per unique utterance and records
 * the mapping in `content/generated/audio-manifest.json`. Until this module
 * existed, nothing read that file: the generator was honest about producing
 * clips and the player never learned they were there. This closes the seam.
 *
 * The manifest is optional. A checkout with no generated audio is a valid
 * state, and the player falls back to browser speech; that fallback is why the
 * app works at all today, so a missing manifest must never throw.
 *
 * Server-only: reads from disk. The resulting map is plain strings and travels
 * to the client inside the lesson script.
 */

import fs from "node:fs";
import path from "node:path";

const GENERATED = path.join(process.cwd(), "content", "generated");
const MANIFEST_FILE = "audio-manifest.json";

interface RawManifest {
  entries?: unknown;
}

let cache: Record<string, string> | null = null;

/**
 * Normalise a manifest path to a URL the player can use.
 *
 * The generator writes `/audio/zh/<sha1>.mp3`; older or hand-made manifests may
 * use the relative form `zh/<sha1>.mp3`. Both are accepted and normalised.
 * Anything else — a traversal, an absolute URL, a non-mp3, another host — is
 * rejected: this string ends up in an `<audio src>`, so a bad manifest must not
 * become a redirect.
 */
export function safeAudioUrl(file: unknown): string | null {
  if (typeof file !== "string" || file.length === 0 || file.length > 200) return null;
  const relative = file.startsWith("/audio/") ? file.slice("/audio/".length) : file;
  if (relative.startsWith("/") || relative.includes("..")) return null;
  if (!/^(zh|en)\/[A-Za-z0-9._-]+\.mp3$/.test(relative)) return null;
  return `/audio/${relative}`;
}

function parseEntries(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [audioKey, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof audioKey !== "string" || audioKey.length === 0) continue;
    if (!value || typeof value !== "object") continue;
    const url = safeAudioUrl((value as { file?: unknown }).file);
    if (url) out[audioKey] = url;
  }
  return out;
}

/** Parse manifest JSON. Exported for the tests; never throws. */
export function parseAudioManifest(text: string | null): Record<string, string> {
  if (!text) return {};
  let raw: RawManifest;
  try {
    raw = JSON.parse(text) as RawManifest;
  } catch {
    return {};
  }
  return parseEntries(raw?.entries);
}

/** audioKey -> `/audio/<lang>/<sha1>.mp3`, memoised per process. */
export function audioManifest(): Record<string, string> {
  if (cache) return cache;
  try {
    cache = parseAudioManifest(fs.readFileSync(path.join(GENERATED, MANIFEST_FILE), "utf8"));
  } catch {
    // No generated audio yet, or an unreadable pack: fall back silently.
    cache = {};
  }
  return cache;
}

/**
 * The subset of the manifest a single lesson needs. Limiting this to the keys
 * the lesson actually uses keeps the payload from growing with coverage.
 */
export function audioForKeys(
  keys: ReadonlyArray<string>,
  manifest: Record<string, string> = audioManifest(),
): Record<string, string> | undefined {
  const out: Record<string, string> = {};
  for (const key of keys) {
    const url = manifest[key];
    if (url) out[key] = url;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}
