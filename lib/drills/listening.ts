/**
 * Listening drills built from the authored dialogue corpus.
 *
 * Two directions, because they train different things:
 *
 *   - `audio`   — hear a real line, choose its English meaning. This is
 *                 perception of connected speech, not word recognition.
 *   - `meaning` — read an English line, choose the Chinese that says it. This
 *                 is retrieval under a meaning-first cue.
 *
 * Every prompt and every distractor is a line a learner will actually meet in
 * the course; nothing is generated. Distractors are drawn from the same band
 * and prefer similar length, so the task cannot be solved by "the short one".
 *
 * Pure and deterministic: seeded mulberry32, no clock, no network. The corpus
 * read is server-side; client components import only types.
 */

import type { HskBand } from "@/content/schema";

import { getDialoguePacks } from "@/lib/content/dialogues";
import {
  dialogueEntryForTurn,
  dialogueTalkerForVoice,
  resolveDialogueTurnAudio,
} from "@/lib/audio/dialogue-audio";

import {
  gradeListening,
  LISTENING_MAX_OPTIONS,
  LISTENING_MIN_OPTIONS,
  mulberry32,
  type ListeningCoverage,
  type ListeningItem,
  type ListeningKind,
} from "./listening-grade";

export {
  gradeListening,
  LISTENING_MAX_OPTIONS,
  LISTENING_MIN_OPTIONS,
  mulberry32,
} from "./listening-grade";
export type {
  ListeningCoverage,
  ListeningItem,
  ListeningKind,
} from "./listening-grade";

export interface GenerateListeningOptions {
  band: HskBand;
  count: number;
  seed: number;
  kind: ListeningKind;
}

const BANDS: readonly number[] = [1, 2, 3, 4, 5, 6, 7];
const MAX_ITEMS = 200;
const MIN_HANZI = 2;
const MAX_HANZI = 30;

function isBand(value: number): value is HskBand {
  return BANDS.includes(value);
}

export function shuffleInPlace<T>(values: T[], random: () => number): T[] {
  for (let i = values.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const tmp = values[i];
    values[i] = values[j];
    values[j] = tmp;
  }
  return values;
}

interface Line {
  unitId: string;
  band: HskBand;
  speaker: "A" | "B";
  hanzi: string;
  pinyin: string;
  en: string;
  /**
   * Position in its dialogue.
   *
   * Kept so the rendered audio can be found again: the manifest is keyed by
   * `unitId#turnIndex`, not by text, because the same line spoken by two
   * different speakers is two different clips.
   */
  turnIndex: number;
}

let lineCache: Map<HskBand, Line[]> | null = null;

/** Every usable dialogue line, grouped by band and de-duplicated. */
function linesByBand(): Map<HskBand, Line[]> {
  if (lineCache) return lineCache;

  const byBand = new Map<HskBand, Line[]>();
  for (const pack of getDialoguePacks()) {
    if (!isBand(pack.band)) continue;
    const band = pack.band;
    const list = byBand.get(band) ?? [];
    const seen = new Set(list.map((line) => `${line.hanzi}\u0000${line.en}`));

    for (const dialogue of pack.dialogues) {
      for (const [turnIndex, turn] of (dialogue.turns ?? []).entries()) {
        const hanzi = (turn.hanzi ?? "").trim();
        const en = (turn.en ?? "").trim();
        if (!hanzi || !en) continue;
        if (hanzi.length < MIN_HANZI || hanzi.length > MAX_HANZI) continue;
        const key = `${hanzi}\u0000${en}`;
        if (seen.has(key)) continue;
        seen.add(key);
        list.push({
          unitId: dialogue.unitId,
          band,
          speaker: turn.speaker === "B" ? "B" : "A",
          hanzi,
          pinyin: (turn.pinyin ?? "").trim(),
          en,
          turnIndex,
        });
      }
    }

    if (list.length > 0) byBand.set(band, list);
  }

  lineCache = byBand;
  return lineCache;
}

function promptOf(line: Line, kind: ListeningKind): string {
  return kind === "audio" ? line.hanzi : line.en;
}

function answerOf(line: Line, kind: ListeningKind): string {
  return kind === "audio" ? line.en : line.hanzi;
}

function span(text: string): number {
  return [...text].length;
}

function clampCount(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(MAX_ITEMS, Math.max(0, Math.floor(value)));
}

/**
 * Pick up to `count` items. If the band cannot supply distinct distractors for
 * an item, that item is skipped; the set is shorter rather than padded with
 * duplicates or lines from another band.
 */
export function generateListening(options: GenerateListeningOptions): ListeningItem[] {
  const wanted = clampCount(options.count);
  if (wanted <= 0 || !isBand(options.band)) return [];

  const lines = linesByBand().get(options.band) ?? [];
  if (lines.length < LISTENING_MIN_OPTIONS) return [];

  const random = mulberry32(options.seed);

  // Stable base order, then shuffle, so a seed is portable across runtimes.
  const order = [...lines].sort((a, b) => a.hanzi.localeCompare(b.hanzi, "zh"));
  shuffleInPlace(order, random);

  const items: ListeningItem[] = [];
  const usedPrompts = new Set<string>();

  for (const line of order) {
    if (items.length >= wanted) break;

    const prompt = promptOf(line, options.kind);
    if (usedPrompts.has(prompt)) continue;

    const answer = answerOf(line, options.kind);

    const pool = lines
      .filter((candidate) => candidate !== line)
      .filter((candidate) => answerOf(candidate, options.kind) !== answer)
      .filter((candidate) => promptOf(candidate, options.kind) !== prompt);

    // Prefer distractors of a similar length; a wild length difference gives
    // the answer away without any listening.
    pool.sort((a, b) => {
      const da = Math.abs(span(answerOf(a, options.kind)) - span(answer));
      const db = Math.abs(span(answerOf(b, options.kind)) - span(answer));
      if (da !== db) return da - db;
      return a.hanzi.localeCompare(b.hanzi, "zh");
    });

    const seenOptions = new Set<string>([answer]);
    const distractors: string[] = [];
    for (const candidate of pool) {
      const text = answerOf(candidate, options.kind);
      if (seenOptions.has(text)) continue;
      seenOptions.add(text);
      distractors.push(text);
      if (distractors.length >= LISTENING_MAX_OPTIONS - 1) break;
    }

    if (distractors.length < LISTENING_MIN_OPTIONS - 1) continue;

    // Vary how many options an item has (3 or 4) so four-option guessing does
    // not become a habit.
    const extra = distractors.length > LISTENING_MIN_OPTIONS - 1 && random() < 0.5 ? 1 : 0;
    const optionCount = LISTENING_MIN_OPTIONS + extra;
    const chosen = distractors.slice(0, optionCount - 1);
    const optionText = shuffleInPlace([answer, ...chosen], random);

    items.push({
      id: `ls-${options.kind}-${options.band}-${options.seed}-${items.length}`,
      kind: options.kind,
      band: options.band,
      unitId: line.unitId,
      speaker: line.speaker,
      turnIndex: line.turnIndex,
      hanzi: line.hanzi,
      pinyin: line.pinyin,
      en: line.en,
      ...audioFor(line),
      options: optionText,
      answerIndex: optionText.indexOf(answer),
    });
    usedPrompts.add(prompt);
  }

  return items;
}

/**
 * The recorded line, when one exists.
 *
 * Absent is a valid state: a checkout without generated audio still drills,
 * using browser speech. The caller records which happened, because a pass on
 * the operating system's voice is weaker evidence than a pass on the course's.
 */
function audioFor(line: Line): { audio?: string; talker?: string } {
  const file = resolveDialogueTurnAudio(line.unitId, line.turnIndex);
  if (!file) return {};
  const entry = dialogueEntryForTurn(line.unitId, line.turnIndex);
  const talker = entry ? dialogueTalkerForVoice(entry.voice) : null;
  return talker ? { audio: file, talker: talker.label } : { audio: file };
}

/** How many rendered lines a band has, for UI copy that must not overclaim. */
export function recordedCoverage(band: HskBand): number {
  return (linesByBand().get(band) ?? []).filter((line) => audioFor(line).audio).length;
}

/** How much material a band can support, for honest UI copy. */
export function listeningCoverage(band: HskBand): ListeningCoverage {
  const lines = linesByBand().get(band) ?? [];
  return {
    band,
    lines: lines.length,
    maxItems: lines.length >= LISTENING_MIN_OPTIONS ? lines.length : 0,
  };
}

