/**
 * Runtime audio manifest.
 *
 * `scripts/generate-audio.ts` writes one file per unique utterance and records
 * the mapping in `content/generated/audio-manifest.json`. `scripts/upload-audio.ts`
 * moves those files to object storage and records the public base URL in the
 * same manifest, so the runtime needs no extra configuration and the manifest
 * stays the single source of truth.
 *
 * The manifest is optional. A checkout with no generated audio is a valid
 * state, and the player falls back to browser speech; that fallback is why the
 * app works at all today, so a missing or malformed manifest must never throw.
 *
 * Server-only: reads from disk. The result is plain strings and travels to the
 * client inside the lesson script.
 */

import fs from "node:fs";
import path from "node:path";

const GENERATED = path.join(process.cwd(), "content", "generated");
const MANIFEST_FILE = "audio-manifest.json";

export interface AudioIndex {
  /** Public origin for the clips, no trailing slash. Empty means same-origin. */
  base: string;
  /** audioKey -> `/audio/<lang>/<sha1>.mp3` */
  entries: Record<string, string>;
  /**
   * audioKey -> real clip length in milliseconds, when the manifest records it.
   *
   * The lesson timeline used to be laid out from an estimate of how long the
   * text takes to say, and the estimate is wrong by half a second either way on
   * ordinary words. The player advances on that timeline, so a clip longer than
   * its slot was cut off mid-syllable and a shorter one left dead air. The
   * length of the file is the one number that cannot be estimated.
   */
  durations: Record<string, number>;
}

const EMPTY: AudioIndex = { base: "", entries: {}, durations: {} };

let cache: AudioIndex | null = null;

/**
 * Normalise a manifest path to a path under `/audio`.
 *
 * The generator writes `/audio/zh/<sha1>.mp3`; older or hand-made manifests may
 * use `zh/<sha1>.mp3`. Both are accepted. Anything else — a traversal, an
 * absolute URL, a non-mp3, another host — is rejected: this string ends up in
 * an `<audio src>`, so a bad manifest must not become a redirect.
 */
export function safeAudioUrl(file: unknown): string | null {
  if (typeof file !== "string" || file.length === 0 || file.length > 200) return null;
  const relative = file.startsWith("/audio/") ? file.slice("/audio/".length) : file;
  if (relative.startsWith("/") || relative.includes("..")) return null;
  if (!/^(zh|en)\/[A-Za-z0-9._-]+\.mp3$/.test(relative)) return null;
  return `/audio/${relative}`;
}

/**
 * The manifest's `base` is written by the upload script after a successful
 * upload. Only https origins are accepted; an http or relative value would
 * either break on an https page or silently reintroduce same-origin paths.
 */
export function safeBase(base: unknown): string {
  if (typeof base !== "string" || base.length === 0) return "";
  if (base.length > 300) return "";
  let url: URL;
  try {
    url = new URL(base);
  } catch {
    return "";
  }
  if (url.protocol !== "https:") return "";
  if (url.pathname !== "/" && url.pathname !== "") return "";
  if (url.search || url.hash) return "";
  return url.origin;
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

/**
 * Clip lengths, read only from entries whose audio URL was also accepted.
 *
 * An entry without a duration is simply absent: the timeline falls back to the
 * estimate for it, which is the old behaviour, rather than failing the lesson.
 */
function parseDurations(
  raw: unknown,
  accepted: Readonly<Record<string, string>>,
): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [audioKey, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!(audioKey in accepted)) continue;
    if (!value || typeof value !== "object") continue;
    const ms = (value as { durationMs?: unknown }).durationMs;
    if (typeof ms !== "number" || !Number.isFinite(ms) || ms <= 0) continue;
    // A clip over ten minutes is a corrupt read, not audio.
    if (ms > 600_000) continue;
    out[audioKey] = Math.round(ms);
  }
  return out;
}

/** Parse manifest JSON. Exported for the tests; never throws. */
export function parseAudioManifest(text: string | null): AudioIndex {
  if (!text) return EMPTY;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return EMPTY;
  }
  if (!raw || typeof raw !== "object") return EMPTY;
  const record = raw as { entries?: unknown; base?: unknown };
  const entries = parseEntries(record.entries);
  return {
    base: safeBase(record.base),
    entries,
    durations: parseDurations(record.entries, entries),
  };
}

/** The manifest for this process, memoised. */
export function audioIndex(): AudioIndex {
  if (cache) return cache;
  try {
    cache = parseAudioManifest(fs.readFileSync(path.join(GENERATED, MANIFEST_FILE), "utf8"));
  } catch {
    // No generated audio yet, or an unreadable pack: fall back silently.
    cache = EMPTY;
  }
  return cache;
}

/** Absolute URL for one clip. Same-origin paths are returned unchanged. */
export function resolveAudioUrl(pathname: string, base: string): string {
  return base ? `${base}${pathname}` : pathname;
}

/** True when the clip is present in this checkout's `public/audio`. */
export function localClipExists(pathname: string): boolean {
  try {
    return fs.statSync(path.join(process.cwd(), "public", pathname.replace(/^\//, ""))).isFile();
  } catch {
    return false;
  }
}

/**
 * One clip by key, for a page that renders a single word or sentence.
 *
 * `audioForKeys` returns a record because a lesson needs many clips at once;
 * a vocabulary page needs one, and `undefined` must be distinguishable from
 * an empty string so the caller can fall back to browser speech.
 */
export function audioUrlForKey(
  key: string | undefined | null,
  index: AudioIndex = audioIndex(),
  options: AudioResolveOptions = {},
): string | null {
  if (!key) return null;
  const resolved = audioForKeys([key], index, options);
  return resolved?.[key] ?? null;
}

export interface AudioResolveOptions {
  /**
   * Development only: prefer a clip that is on disk over the storage base, so
   * working offline does not turn every lesson into a network request. A
   * production build always uses `base` when one is recorded.
   */
  preferLocal?: boolean;
}

/**
 * The subset of the manifest a single lesson needs, resolved to playable URLs.
 * Limiting this to the keys the lesson uses keeps the payload from growing with
 * coverage.
 */
export function audioForKeys(
  keys: ReadonlyArray<string>,
  index: AudioIndex = audioIndex(),
  options: AudioResolveOptions = {},
): Record<string, string> | undefined {
  const out: Record<string, string> = {};
  for (const key of keys) {
    const pathname = index.entries[key];
    if (!pathname) continue;
    const useLocal = options.preferLocal && localClipExists(pathname);
    out[key] = useLocal ? pathname : resolveAudioUrl(pathname, index.base);
  }
  return Object.keys(out).length > 0 ? out : undefined;
}
