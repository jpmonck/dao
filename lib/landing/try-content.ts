/**
 * What the landing page shows a stranger, read from the corpus.
 *
 * These three pieces used to be three paragraphs of prose about what the product
 * does. This module replaces the prose with the material itself — the four tones
 * on real recorded audio, two turns of a real graded dialogue, and the
 * decomposition of a real character — resolved once at build time.
 *
 * It lives here rather than in the component so it can be tested without a DOM,
 * and so the fallbacks are explicit: if the corpus moves and a piece cannot be
 * resolved, the column is *absent* rather than rendered as a placeholder. A
 * landing page that quietly shows an empty box is worse than one that shows two
 * columns.
 */

import { toneVoiceTalkers, type ToneVoiceManifest } from '../audio/tone-voices';
import { loadToneVoiceManifest } from '../audio/tone-voices';
import { getCharacterGraph } from '../content/load';
import { readText, readingTable } from '../reading/corpus';

export interface LandingTone {
  tone: 1 | 2 | 3 | 4;
  hanzi: string;
  pinyin: string;
  gloss: string;
  /** Same-origin clip path; the column is omitted entirely if any is missing. */
  audio: string;
}

export interface LandingTurn {
  speaker: string;
  hanzi: string;
  pinyin: string;
  en: string;
}

export interface LandingDialogue {
  id: string;
  title: string;
  turns: LandingTurn[];
}

export interface LandingDecomposition {
  hanzi: string;
  gloss: string;
  components: Array<{ char: string; pinyin: string; gloss: string }>;
}

/**
 * 妈 麻 马 骂 — one syllable, four words.
 *
 * Chosen deliberately over "whatever sorts first": the four glosses have to make
 * sense as a set for the contrast to land, and `ma` is the textbook case. Chosen
 * by plain pinyin rather than by index so a regenerated manifest cannot silently
 * swap in a syllable like 哎/癌/矮/爱, whose second tone is not a word a beginner
 * should meet on a landing page.
 */
export function landingTones(manifest?: ToneVoiceManifest): LandingTone[] {
  let resolved: ToneVoiceManifest;
  try {
    resolved = manifest ?? loadToneVoiceManifest();
  } catch {
    return [];
  }

  const talker = toneVoiceTalkers(resolved)[0];
  if (!talker) return [];

  const syllable = resolved.syllables.find((entry) => entry.plain === 'ma');
  if (!syllable) return [];

  const rows: LandingTone[] = [];
  for (const word of syllable.words) {
    const clip = word.audio[talker];
    // Every tone must be audible or the illustration claims something it cannot
    // demonstrate. A half-filled set is not shown at all.
    if (!clip) return [];
    rows.push({
      tone: word.tone,
      hanzi: word.hanzi,
      pinyin: word.pinyin,
      gloss: firstSense(word.gloss),
      audio: clip.file,
    });
  }
  if (rows.length !== 4) return [];
  return rows.sort((left, right) => left.tone - right.tone);
}

/**
 * The shortest real band-1 dialogue.
 *
 * `hsk1-u016` is "how much is this one / five yuan" — three turns, and the
 * clearest thing in the corpus to show someone who has never read Chinese. It is
 * named rather than picked by length so the copy around it stays true, and the
 * fallback is the shortest band-1 reading so a renumbered corpus degrades to
 * something real instead of nothing.
 */
export function landingDialogue(): LandingDialogue | null {
  const preferred = readText('hsk1-u016', 1);
  if (preferred) return shape(preferred.text.id, preferred.text.title, preferred.text.turns);

  const shortest = readingTable()
    .filter((entry) => entry.band === 1)
    .sort((left, right) => left.length - right.length)[0];
  if (!shortest) return null;
  const fallback = readText(shortest.id, 1);
  if (!fallback) return null;
  return shape(fallback.text.id, fallback.text.title, fallback.text.turns);
}

function shape(
  id: string,
  title: string,
  turns: ReadonlyArray<{ speaker: string; hanzi: string; pinyin: string; en: string }>,
): LandingDialogue | null {
  const kept = turns.slice(0, 3).map((turn) => ({
    speaker: turn.speaker,
    hanzi: turn.hanzi,
    pinyin: turn.pinyin,
    en: turn.en,
  }));
  return kept.length > 0 ? { id, title, turns: kept } : null;
}

/**
 * 好, built from 女 and 子.
 *
 * The point of the column is that a character is a structure rather than a
 * picture, so a character with no decomposition would make it a lie. 好 is taught
 * in unit one, which matters: the landing page must not show off a character the
 * course has not reached.
 */
export function landingDecomposition(): LandingDecomposition | null {
  const graph = getCharacterGraph('好');
  if (!graph || graph.components.length < 2) return null;
  return {
    hanzi: '好',
    gloss: graph.gloss[0] ?? '',
    components: graph.components.map((part) => ({
      char: part.char,
      pinyin: part.pinyin ?? '',
      gloss: part.gloss ?? '',
    })),
  };
}

/** First sense only: three glosses on one line stops being readable. */
function firstSense(gloss: string): string {
  return gloss.split(';')[0]?.trim() || gloss;
}
