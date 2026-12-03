/**
 * Build a speaking loop from the authored dialogue corpus.
 *
 * Server-only: it reads the content pack and the generated audio manifest.
 *
 * The scene is authored, and so is every line the app says. That is the
 * constraint that makes this honest: the app cannot invent vocabulary the
 * learner has not met, because it never invents a line at all in scripted mode.
 * The plan builder rejects any exchange whose prompt, expected answer or next
 * line uses a character outside the unit's taught vocabulary.
 *
 * What makes it a conversation rather than a recital is downstream: the learner
 * answers without the Mandarin line printed, the app checks what was actually
 * said, and the branch (`lib/speaking/reply.ts`) decides whether the scene
 * continues, repeats, or moves on.
 */

import type { HskBand } from "@/content/schema";
import type { Dialogue, DialogueTurn } from "@/lib/content/dialogues";
import { getDialogue } from "@/lib/content/dialogues";
import { getUnit, getUnits, getWordsForUnit, getWordsTaughtBefore } from "@/lib/content/load";
import { resolveDialogueTurnAudio } from "@/lib/audio/dialogue-audio";
import { usesOnlyMetVocabulary } from "@/lib/audio/build-lesson";
import type { SpeakingExchange, SpeakingPlan } from "./types";

/** Four is enough to need a second reply, and cheap enough to finish in a minute. */
export const MAX_EXCHANGES = 4;

const PUNCTUATION = /[\s，。！？、；：""''（）《》〈〉…—·,\.!\?;:'"()\[\]{}\-]/g;
const HAN = /[\u3400-\u9fff]/;
const CLAUSE = /[，。！？、；：""''（）《》〈〉…—!?,;:]/;

function contentLength(text: string): number {
  return [...text.replace(PUNCTUATION, "")].length;
}

function content(text: string): string {
  return text.replace(PUNCTUATION, "");
}

/** Prefixes of the authored answer that are still a complete reply. */
export function acceptsFor(expectedHanzi: string): string[] {
  const full = content(expectedHanzi);
  const clauses = expectedHanzi
    .split(CLAUSE)
    .map((clause) => content(clause))
    .filter((clause) => clause.length > 0);

  const accepts: string[] = [];
  for (let index = 1; index < clauses.length; index += 1) {
    const prefix = clauses.slice(0, index).join("");
    if (prefix.length >= 3 && prefix.length < full.length) accepts.push(prefix);
  }
  return [...new Set(accepts)];
}

function namePrefix(expectedHanzi: string): string | null {
  const text = content(expectedHanzi);
  for (const prefix of ["我叫", "我姓"]) {
    if (text.startsWith(prefix)) return prefix;
  }
  return null;
}

interface Pair {
  promptIndex: number;
  expectedIndex: number;
  followUpIndex: number | null;
  prompt: DialogueTurn;
  expected: DialogueTurn;
  followUp: DialogueTurn | null;
}

interface Scene {
  unitId: string;
  title: string;
  setting: string;
  pairs: Pair[];
}

function usable(
  turn: DialogueTurn,
  met: Parameters<typeof usesOnlyMetVocabulary>[1],
  names: readonly string[],
): boolean {
  if (names.some((name) => name.length > 0 && turn.hanzi.includes(name))) return false;
  if (!usesOnlyMetVocabulary(turn.hanzi, met)) return false;
  const length = contentLength(turn.hanzi);
  return length >= 2 && length <= 24;
}

function pairsOf(dialogue: Dialogue, met: Parameters<typeof usesOnlyMetVocabulary>[1]): Pair[] {
  const names = (dialogue.names ?? []).map((entry) => entry.hanzi);
  const pairs: Pair[] = [];
  for (let index = 0; index < dialogue.turns.length - 1; index += 1) {
    const prompt = dialogue.turns[index];
    const expected = dialogue.turns[index + 1];
    if (!prompt || !expected) continue;
    if (prompt.speaker !== "A" || expected.speaker !== "B") continue;
    if (!usable(prompt, met, names) || !usable(expected, met, names)) continue;

    const candidate = dialogue.turns[index + 2];
    const followUp =
      candidate && candidate.speaker === "A" && usable(candidate, met, names) ? candidate : null;

    pairs.push({
      promptIndex: index,
      expectedIndex: index + 1,
      followUpIndex: followUp ? index + 2 : null,
      prompt,
      expected,
      followUp,
    });
  }
  return pairs;
}

/**
 * Scenes in the order a learner at `position` should meet them.
 *
 * Every scene has already been checked against *its own* unit's vocabulary, so a
 * scene from unit 17 is readable — to someone who has finished unit 17. A
 * beginner in unit 1 was being handed it first, because the pool was the whole
 * band in syllabus order and the seed just rotated it.
 *
 * So the bands are ordered by nearness rather than filtered: units at or just
 * behind the learner's position come first, then the rest in syllabus order. The
 * pool is never narrowed, because narrowing it is what would leave a first-week
 * learner with no scene at all — unit 1 has sixteen words and a dialogue that
 * names a person, which is a shadowing exercise, not a conversation. Preferring
 * what they can nearly read is the most a beginner's loop can honestly claim.
 *
 * `position` is a unit index within the band. Omitted means "no preference",
 * which is what a direct visit to `/speaking?band=2` still gets.
 */
function scenesFor(band: HskBand, position?: number): Scene[] {
  const scenes: Scene[] = [];
  const units = getUnits(band);
  const ordered = units.slice();
  for (const unit of ordered) {
    const dialogue = getDialogue(unit.id);
    if (!dialogue) continue;
    const met = [...getWordsTaughtBefore(unit), ...getWordsForUnit(unit.id)];
    const pairs = pairsOf(dialogue, met);
    if (pairs.length === 0) continue;
    scenes.push({
      unitId: unit.id,
      title: dialogue.title,
      setting: dialogue.setting,
      pairs,
    });
  }
  return scenes;
}

function toExchange(scene: Scene, pair: Pair, position: number): SpeakingExchange {
  const expectedHanzi = pair.expected.hanzi;
  return {
    id: `${scene.unitId}.${pair.promptIndex}`,
    unitId: scene.unitId,
    sceneTitle: scene.title,
    sceneSetting: scene.setting,
    promptHanzi: pair.prompt.hanzi,
    promptPinyin: pair.prompt.pinyin,
    promptEn: pair.prompt.en,
    promptAudio: resolveDialogueTurnAudio(scene.unitId, pair.promptIndex),
    expectedHanzi,
    expectedPinyin: pair.expected.pinyin,
    expectedEn: pair.expected.en,
    expectedAudio: resolveDialogueTurnAudio(scene.unitId, pair.expectedIndex),
    accepts: acceptsFor(expectedHanzi),
    yesNo: /[吗呢]/.test(pair.prompt.hanzi),
    acceptPrefix: namePrefix(expectedHanzi),
    followUpHanzi: pair.followUp?.hanzi ?? null,
    followUpPinyin: pair.followUp?.pinyin ?? null,
    followUpEn: pair.followUp?.en ?? null,
    followUpAudio:
      pair.followUpIndex === null
        ? null
        : resolveDialogueTurnAudio(scene.unitId, pair.followUpIndex),
    position,
  };
}

/**
 * The scenes in the order this learner should meet them.
 *
 * Near scenes lead outright, and the seed rotates *inside* each group rather than
 * across the whole band. Rotating across the band was the bug: `position` would
 * have reordered the list while seed 15 still walked into unit seventeen first,
 * so the ordering only helped the seeds that already happened to be near.
 *
 * Near means "at or one unit behind the learner, plus two ahead" — enough that a
 * unit just finished and the one being taught both count as current. A learner
 * with no position, or one past the end of the band, has every scene near and
 * gets the plain syllabus walk, exactly as before.
 *
 * The far group is never dropped: it is the fallback that keeps a first-week
 * loop non-empty, because unit 1 has sixteen words and a dialogue that names a
 * person — a shadowing exercise, not a conversation.
 */
function rotateNear(scenes: ReadonlyArray<Scene>, position: number | undefined, seed: number): Scene[] {
  const rotate = (group: ReadonlyArray<Scene>): Scene[] => {
    if (group.length === 0) return [];
    const start = ((((seed - 1) * 2) % group.length) + group.length) % group.length;
    return [...group.slice(start), ...group.slice(0, start)];
  };
  if (position === undefined) return rotate(scenes);

  const near: Scene[] = [];
  const far: Scene[] = [];
  for (const scene of scenes) {
    const index = getUnit(scene.unitId)?.index ?? 0;
    (index <= position + 2 ? near : far).push(scene);
  }
  return [...rotate(near), ...rotate(far)];
}

/**
 * Deterministic for a (band, seed) pair.
 *
 * The seed advances by two scenes each loop rather than one. A loop consumes a
 * scene and the beginning of the next, so stepping by one would repeat the
 * bridge line and leave the twelfth distinct prompt unreachable; stepping by
 * two gives three loops twelve unshared lines.
 */
export function buildSpeakingPlan(input: {
  band: HskBand;
  seed: number;
  /** The learner's unit index in the band, when it is known. */
  position?: number;
}): SpeakingPlan {
  const scenes = scenesFor(input.band, input.position);
  if (scenes.length === 0) {
    return { band: input.band, seed: input.seed, exchanges: [], scenes: [] };
  }

  const seed = Number.isFinite(input.seed) ? Math.max(0, Math.floor(input.seed)) : 1;
  const ordered = rotateNear(scenes, input.position, seed);

  const exchanges: SpeakingExchange[] = [];
  const used = new Set<string>();
  for (const scene of ordered) {
    for (const pair of scene.pairs) {
      if (exchanges.length >= MAX_EXCHANGES) break;
      const id = `${scene.unitId}.${pair.promptIndex}`;
      if (used.has(id)) continue;
      used.add(id);
      exchanges.push(toExchange(scene, pair, exchanges.length + 1));
    }
    if (exchanges.length >= MAX_EXCHANGES) break;
  }

  const sceneOrder = new Set<string>();
  for (const exchange of exchanges) sceneOrder.add(exchange.unitId);
  const usedScenes = ordered
    .filter((scene) => sceneOrder.has(scene.unitId))
    .map((scene) => ({ unitId: scene.unitId, title: scene.title, setting: scene.setting }));

  return { band: input.band, seed, exchanges, scenes: usedScenes };
}

/**
 * Every character the learner has met in the units a plan draws from.
 *
 * Used to validate a model reply before it is shown. Character coverage is the
 * same rule the lesson builder uses for its own lines; it is deliberately not
 * a word-level check, because a compound whose characters were each met is
 * readable even if the compound itself is new.
 */
export function metCharactersForUnits(unitIds: ReadonlyArray<string>): Set<string> {
  const met = new Set<string>();
  for (const unitId of new Set(unitIds)) {
    const unit = getUnit(unitId);
    if (!unit) continue;
    for (const word of [...getWordsTaughtBefore(unit), ...getWordsForUnit(unit.id)]) {
      for (const char of Array.from(word.hanzi)) {
        if (HAN.test(char)) met.add(char);
      }
    }
  }
  return met;
}
