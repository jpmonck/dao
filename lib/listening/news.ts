/**
 * Two-minute news bulletins for the listening.news measurement.
 *
 * Server-side only: reads the bulletin file and the audio manifest. The drill
 * receives finished items, including the question keys, because grading happens
 * in the browser and the evidence is the practice log.
 *
 * The bar this serves (`listening.news`) is six questions on an unseen
 * two-minute broadcast with no transcript. Two things are therefore load-bearing:
 * the audio must exist and be roughly two minutes, and the transcript must not
 * be sent to the page before the questions are answered. The second is the
 * component's job; this module only refuses to emit an item without audio.
 */
import fs from "node:fs";
import path from "node:path";

import { NEWS_LISTEN_QUESTIONS } from "@/lib/listening/news-shared";

export interface BroadcastQuestion {
  prompt: string;
  options: string[];
  /** Index of the right option. */
  answer: number;
  /** The line of the bulletin that settles it. Shown after answering. */
  because: string;
}

export interface Broadcast {
  id: string;
  title: string;
  /** Not sent to the drill until the questions are done. */
  hanzi: string;
  en: string;
  questions: BroadcastQuestion[];
}

export interface BroadcastItem extends Broadcast {
  audio: string;
  voice: string;
  bytes: number;
  /** Recorded duration in seconds, when the manifest knows it. */
  seconds: number | null;
}

interface AudioEntry {
  file: string;
  voice: string;
  bytes: number;
  seconds: number | null;
}

let cache: { items: BroadcastItem[]; missing: string[] } | null = null;

function readBroadcasts(): Broadcast[] {
  try {
    const parsed = JSON.parse(
      fs.readFileSync(
        path.join(process.cwd(), "content", "listening", "news-broadcast.json"),
        "utf8",
      ),
    ) as { broadcasts?: unknown };
    if (!Array.isArray(parsed.broadcasts)) return [];
    return (parsed.broadcasts as Array<Record<string, unknown>>)
      .filter(
        (row) =>
          typeof row.id === "string" &&
          typeof row.hanzi === "string" &&
          Array.isArray(row.questions),
      )
      .map((row) => ({
        id: row.id as string,
        title: typeof row.title === "string" ? row.title : (row.id as string),
        hanzi: row.hanzi as string,
        en: typeof row.en === "string" ? row.en : "",
        questions: (row.questions as Array<Record<string, unknown>>)
          .filter(
            (question) =>
              typeof question.prompt === "string" &&
              Array.isArray(question.options) &&
              typeof question.answer === "number",
          )
          .map((question) => ({
            prompt: question.prompt as string,
            options: (question.options as unknown[]).map(String),
            answer: question.answer as number,
            because: typeof question.because === "string" ? question.because : "",
          })),
      }));
  } catch {
    return [];
  }
}

function readAudio(): Map<string, AudioEntry> {
  const map = new Map<string, AudioEntry>();
  try {
    const parsed = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "content", "generated", "news-audio.json"), "utf8"),
    ) as { entries?: unknown };
    if (!Array.isArray(parsed.entries)) return map;
    for (const raw of parsed.entries as Array<Record<string, unknown>>) {
      if (typeof raw.id !== "string" || typeof raw.file !== "string") continue;
      map.set(raw.id, {
        file: raw.file,
        voice: typeof raw.voice === "string" ? raw.voice : "",
        bytes: typeof raw.bytes === "number" ? raw.bytes : 0,
        seconds: typeof raw.seconds === "number" ? raw.seconds : null,
      });
    }
  } catch {
    return map;
  }
  return map;
}

function build(): { items: BroadcastItem[]; missing: string[] } {
  if (cache) return cache;
  const audio = readAudio();
  const missing: string[] = [];
  const items: BroadcastItem[] = [];

  for (const broadcast of readBroadcasts()) {
    const entry = audio.get(broadcast.id);
    if (!entry) {
      missing.push(broadcast.id);
      continue;
    }
    // Six questions is the milestone's number. A bulletin with five would be a
    // different bar under the same name, so it is dropped and reported.
    if (broadcast.questions.length !== NEWS_LISTEN_QUESTIONS) {
      missing.push(`${broadcast.id} (${broadcast.questions.length} questions)`);
      continue;
    }
    for (const question of broadcast.questions) {
      if (question.options.length !== 4) {
        missing.push(`${broadcast.id} (option count)`);
        break;
      }
    }
    items.push({
      ...broadcast,
      audio: `/audio/${entry.file}`,
      voice: entry.voice,
      bytes: entry.bytes,
      seconds: entry.seconds,
    });
  }

  cache = { items, missing };
  return cache;
}

export function broadcastItems(): BroadcastItem[] {
  return build().items;
}

export function broadcastMissing(): string[] {
  return build().missing;
}

export function broadcastItem(id: string): BroadcastItem | null {
  return broadcastItems().find((item) => item.id === id) ?? null;
}
