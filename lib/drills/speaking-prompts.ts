/**
 * Speaking prompts, drawn from the authored dialogue corpus.
 *
 * Server-side only. The prompts are lines the course already taught, so the
 * learner is producing something they have met in context rather than reading a
 * random sentence off a list. Short lines first: a beginner should say six
 * characters clearly before attempting a clause.
 */
import type { HskBand } from "@/content/schema";
import { resolveDialogueTurnAudio } from "@/lib/audio/dialogue-audio";
import { getDialoguePacks } from "@/lib/content/dialogues";
import type { SpeakingPrompt } from "./speaking";

const BANDS: readonly number[] = [1, 2, 3, 4, 5, 6, 7];
const PUNCTUATION = /[\s，。！？、；：""''（）《》…—·,\.!\?;:'"()\[\]{}\-]/g;

function isBand(value: number): value is HskBand {
  return BANDS.includes(value);
}

function countCharacters(hanzi: string): number {
  return [...hanzi.replace(PUNCTUATION, "")].length;
}

let cache: Map<HskBand, SpeakingPrompt[]> | null = null;

function promptsByBand(): Map<HskBand, SpeakingPrompt[]> {
  if (cache) return cache;
  const byBand = new Map<HskBand, SpeakingPrompt[]>();

  for (const pack of getDialoguePacks()) {
    if (!isBand(pack.band)) continue;
    const list = byBand.get(pack.band) ?? [];
    const seen = new Set(list.map((prompt) => prompt.hanzi));

    for (const dialogue of pack.dialogues) {
      for (const [turnIndex, turn] of (dialogue.turns ?? []).entries()) {
        const hanzi = (turn.hanzi ?? '').trim();
        const en = (turn.en ?? '').trim();
        if (!hanzi || !en) continue;
        const length = countCharacters(hanzi);
        // Under three characters is a word; over sixteen is a memory test.
        if (length < 3 || length > 16) continue;
        if (seen.has(hanzi)) continue;
        seen.add(hanzi);
        list.push({
          id: `say-${dialogue.unitId}-${list.length}`,
          band: pack.band,
          unitId: dialogue.unitId,
          hanzi,
          pinyin: (turn.pinyin ?? '').trim(),
          en,
          length,
          turnIndex,
          audio: resolveDialogueTurnAudio(dialogue.unitId, turnIndex),
        });
      }
    }
    if (list.length > 0) byBand.set(pack.band, list);
  }

  // Shortest first: a speaking drill that opens with a ten-character clause
  // teaches the learner that they cannot do it.
  for (const list of byBand.values()) list.sort((a, b) => a.length - b.length);
  cache = byBand;
  return cache;
}

export interface GenerateSpeakingOptions {
  band: HskBand;
  count: number;
  seed: number;
}

export function generateSpeaking(options: GenerateSpeakingOptions): SpeakingPrompt[] {
  if (!isBand(options.band)) return [];
  const wanted = Math.min(40, Math.max(0, Math.floor(options.count)));
  if (wanted === 0) return [];

  const all = promptsByBand().get(options.band) ?? [];
  if (all.length === 0) return [];

  // Walk a window through the length-sorted list so the difficulty rises within
  // a set but does not restart at 你好 every time.
  const span = Math.max(1, Math.min(wanted, all.length));
  const start = Math.floor((((options.seed % 97) + 97) % 97) / 97 * Math.max(1, all.length - span));
  return all.slice(start, start + span);
}

export function speakingCoverage(band: HskBand): { lines: number; shortest: number; longest: number } {
  const all = promptsByBand().get(band) ?? [];
  return {
    lines: all.length,
    shortest: all[0]?.length ?? 0,
    longest: all[all.length - 1]?.length ?? 0,
  };
}
