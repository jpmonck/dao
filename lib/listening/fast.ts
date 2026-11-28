/**
 * Segmented fast speech for the sound.fast-speech measurement.
 *
 * Server-side only: reads the item file and the audio manifest, and works out how
 * many syllables each segment contains.
 *
 * The syllable count is the number of hanzi in the segment. That is a rule of
 * Chinese rather than an estimate — one character, one syllable — and it holds
 * only because the authored segments avoid erhua and avoid numeral readings that
 * collapse (none of them has 两 or 儿). It is not a general-purpose syllable
 * counter and does not pretend to be one; a segment that broke the rule would
 * make the answer key wrong, so the count is asserted against the text at build
 * time instead of being taken from a dictionary.
 */
import fs from "node:fs";
import path from "node:path";

import { FAST_MIN_SECONDS, FAST_SEGMENTS } from "@/lib/listening/fast-shared";

export interface FastSegment {
  /** `fs-01-3`, the practice-log exercise id. */
  id: string;
  hanzi: string;
  /** The answer: hanzi, one syllable each. */
  syllables: number;
  audio: string;
  bytes: number;
}

export interface FastItem {
  id: string;
  title: string;
  setting: string;
  segments: FastSegment[];
  /** Sum of the syllables across the six segments. */
  syllables: number;
  /** Sum of the recorded durations, when the manifest knows them. */
  seconds: number | null;
}

let cache: { items: FastItem[]; missing: string[] } | null = null;

function countSyllables(text: string): number {
  let count = 0;
  for (const character of text) if (/[\u4e00-\u9fff]/.test(character)) count += 1;
  return count;
}

function readItems(): Array<{ id: string; title: string; setting: string; segments: string[] }> {
  try {
    const parsed = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "content", "listening", "fast.json"), "utf8"),
    ) as { items?: unknown };
    if (!Array.isArray(parsed.items)) return [];
    return (parsed.items as Array<Record<string, unknown>>)
      .filter((row) => typeof row.id === "string" && Array.isArray(row.segments))
      .map((row) => ({
        id: row.id as string,
        title: typeof row.title === "string" ? row.title : (row.id as string),
        setting: typeof row.setting === "string" ? row.setting : "",
        segments: (row.segments as unknown[]).filter(
          (segment): segment is string => typeof segment === "string",
        ),
      }));
  } catch {
    return [];
  }
}

function readAudio(): Map<string, { file: string; bytes: number; seconds: number | null }> {
  const map = new Map<string, { file: string; bytes: number; seconds: number | null }>();
  try {
    const parsed = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "content", "generated", "fast-audio.json"), "utf8"),
    ) as { entries?: unknown };
    if (!Array.isArray(parsed.entries)) return map;
    for (const raw of parsed.entries as Array<Record<string, unknown>>) {
      if (typeof raw.id !== "string" || typeof raw.file !== "string") continue;
      map.set(raw.id, {
        file: raw.file,
        bytes: typeof raw.bytes === "number" ? raw.bytes : 0,
        seconds: typeof raw.seconds === "number" ? raw.seconds : null,
      });
    }
  } catch {
    return map;
  }
  return map;
}

function build(): { items: FastItem[]; missing: string[] } {
  if (cache) return cache;
  const audio = readAudio();
  const items: FastItem[] = [];
  const missing: string[] = [];

  for (const item of readItems()) {
    if (item.segments.length !== FAST_SEGMENTS) {
      missing.push(`${item.id} (${item.segments.length} segments)`);
      continue;
    }
    const segments: FastSegment[] = [];
    let complete = true;
    for (const [index, hanzi] of item.segments.entries()) {
      const id = `${item.id}-${index + 1}`;
      const entry = audio.get(id);
      if (!entry) {
        missing.push(`${item.id} (segment ${index + 1} has no audio)`);
        complete = false;
        break;
      }
      segments.push({
        id,
        hanzi,
        syllables: countSyllables(hanzi),
        audio: `/audio/${entry.file}`,
        bytes: entry.bytes,
      });
    }
    if (!complete) continue;

    const seconds = segments.reduce<number | null>((total, segment) => {
      const entry = audio.get(segment.id);
      if (total === null || entry?.seconds === null || entry?.seconds === undefined) return null;
      return total + entry.seconds;
    }, 0);

    if (seconds !== null && seconds < FAST_MIN_SECONDS) {
      missing.push(`${item.id} (${Math.round(seconds)}s)`);
      continue;
    }

    items.push({
      ...item,
      segments,
      syllables: segments.reduce((total, segment) => total + segment.syllables, 0),
      seconds,
    });
  }

  cache = { items, missing };
  return cache;
}

export function fastItems(): FastItem[] {
  return build().items;
}

export function fastMissing(): string[] {
  return build().missing;
}

export function fastItem(id: string): FastItem | null {
  return fastItems().find((item) => item.id === id) ?? null;
}
