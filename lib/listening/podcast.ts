/**
 * Two-person conversations for the listening.dialogue measurement.
 *
 * Server-side only: reads the conversation file and the audio manifest. The drill
 * receives the item with question keys, because grading happens in the browser
 * and the evidence is the practice log.
 *
 * Two things are load-bearing. The audio has to exist and be at least the
 * milestone's three minutes — under that it is a different test wearing the same
 * name, so the item is dropped and reported rather than quietly asked. And the
 * speaker turns have to be complete: a conversation whose turns do not cover the
 * script would ask questions about lines nobody heard.
 */
import fs from "node:fs";
import path from "node:path";

import { PODCAST_MIN_SECONDS, PODCAST_QUESTIONS } from "@/lib/listening/podcast-shared";

export interface PodcastQuestion {
  prompt: string;
  options: string[];
  answer: number;
  /** The line of the conversation that settles it. Shown after answering. */
  because: string;
}

export interface PodcastTurn {
  speaker: string;
  hanzi: string;
}

export interface Podcast {
  id: string;
  title: string;
  setting: string;
  turns: PodcastTurn[];
  questions: PodcastQuestion[];
}

export interface PodcastItem extends Podcast {
  /** The transcript, joined turn by turn. Not rendered until the tenth answer. */
  hanzi: string;
  audio: string;
  bytes: number;
  seconds: number | null;
  speakers: number;
}

interface AudioEntry {
  file: string;
  bytes: number;
  seconds: number | null;
}

let cache: { items: PodcastItem[]; missing: string[] } | null = null;

function readConversations(): Podcast[] {
  try {
    const parsed = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "content", "listening", "podcast.json"), "utf8"),
    ) as { conversations?: unknown };
    if (!Array.isArray(parsed.conversations)) return [];
    return (parsed.conversations as Array<Record<string, unknown>>)
      .filter(
        (row) => typeof row.id === "string" && Array.isArray(row.turns) && Array.isArray(row.questions),
      )
      .map((row) => ({
        id: row.id as string,
        title: typeof row.title === "string" ? row.title : (row.id as string),
        setting: typeof row.setting === "string" ? row.setting : "",
        turns: (row.turns as Array<Record<string, unknown>>)
          .filter((turn) => typeof turn.hanzi === "string" && typeof turn.speaker === "string")
          .map((turn) => ({ speaker: turn.speaker as string, hanzi: turn.hanzi as string })),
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
      fs.readFileSync(path.join(process.cwd(), "content", "generated", "podcast-audio.json"), "utf8"),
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

function build(): { items: PodcastItem[]; missing: string[] } {
  if (cache) return cache;
  const audio = readAudio();
  const missing: string[] = [];
  const items: PodcastItem[] = [];

  for (const conversation of readConversations()) {
    const entry = audio.get(conversation.id);
    if (!entry) {
      missing.push(conversation.id);
      continue;
    }
    if (conversation.questions.length !== PODCAST_QUESTIONS) {
      missing.push(`${conversation.id} (${conversation.questions.length} questions)`);
      continue;
    }
    if (conversation.turns.length < 6) {
      missing.push(`${conversation.id} (${conversation.turns.length} turns)`);
      continue;
    }
    if (entry.seconds !== null && entry.seconds < PODCAST_MIN_SECONDS) {
      missing.push(`${conversation.id} (${Math.round(entry.seconds)}s)`);
      continue;
    }
    const shortOptions = conversation.questions.some((question) => question.options.length !== 4);
    if (shortOptions) {
      missing.push(`${conversation.id} (option count)`);
      continue;
    }

    items.push({
      ...conversation,
      hanzi: conversation.turns.map((turn) => `${turn.speaker}：${turn.hanzi}`).join("\n"),
      audio: `/audio/${entry.file}`,
      bytes: entry.bytes,
      seconds: entry.seconds,
      speakers: new Set(conversation.turns.map((turn) => turn.speaker)).size,
    });
  }

  cache = { items, missing };
  return cache;
}

export function podcastItems(): PodcastItem[] {
  return build().items;
}

export function podcastMissing(): string[] {
  return build().missing;
}

export function podcastItem(id: string): PodcastItem | null {
  return podcastItems().find((item) => item.id === id) ?? null;
}
