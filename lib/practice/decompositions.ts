/**
 * Which taught characters can be built out of the radicals this app ships.
 *
 * The character builder asks a learner to assemble a character from the radicals
 * it is made of. That needs decomposition data, and no decomposition dataset
 * ships with this repo — the only decomposer here
 * (`lib/lexicon/character-decomposer.ts`) is an LLM call, which cannot grade
 * offline, cannot answer a signed-out learner, and would invent an answer.
 *
 * So the table is curated by hand and deliberately narrow: a character appears
 * only when *every* one of its components is a radical the learner is already
 * being taught. A character built partly from pieces outside the corpus would
 * have to show a tile the learner has never seen, which turns the exercise into
 * guessing. `content/practice/decompositions.json` is the source of truth and
 * `decompositions.test.ts` holds it to the corpus.
 *
 * Components are radical ids in writing order (`想` is `木 目 心`). Duplicates
 * are meaningful — `林` is `木 木` — so the list is not a set.
 */

import decompositionsJson from "@/content/practice/decompositions.json";
import { findRadical } from "@/lib/practice/radicals";

const TABLE: Readonly<Record<string, readonly string[]>> = decompositionsJson;

for (const [character, components] of Object.entries(TABLE)) {
  if (components.length < 2) {
    throw new Error(
      `decompositions.json: ${character} has ${components.length} component(s); a builder item needs at least two`,
    );
  }
  for (const component of components) {
    if (!findRadical(component)) {
      throw new Error(
        `decompositions.json: ${character} is built from ${component}, which is not in the radical corpus`,
      );
    }
  }
}

/** Components for a taught character, or null when it cannot be built. */
export function decompositionFor(character: string): readonly string[] | null {
  return TABLE[character] ?? null;
}

export function buildableCharacters(characters: readonly string[]): string[] {
  return characters.filter((character) => decompositionFor(character) !== null);
}

export const DECOMPOSITION_COUNT = Object.keys(TABLE).length;

/** Every character the builder can present, for cross-checks against the corpus. */
export const DECOMPOSED_CHARACTERS: ReadonlyArray<string> = Object.freeze(
  Object.keys(TABLE),
);
