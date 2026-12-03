import type { GrammarPoint } from "@/content/schema";
import { usesOnlyMetVocabulary } from "@/lib/audio/build-lesson";

/**
 * Which examples a learner can actually read at the unit that introduces the
 * point, and the one rule the page and the ratchet share.
 *
 * The page used to ask a narrower question than the ratchet measured, so the
 * two could disagree; they now call this.
 *
 * ## Why the point's own title counts as met
 *
 * A grammar point's examples illustrate the pattern it teaches, so they contain
 * that pattern's characters — 比 in "A＋比＋B＋形容词", 着 in "动词＋着". Those
 * characters are frequently not in any word the syllabus has taught yet: the
 * point is where the learner meets them, and the sentence is printed directly
 * under the heading that names them. Reporting such a card as "uses words from
 * a unit you have not reached" because it contains 比 is the metric being wrong,
 * not the content: the learner reads 比 in the heading, then reads it in the
 * sentence, which is what teaching a pattern looks like.
 *
 * The allowance is deliberately as narrow as it can be:
 *
 *  - **The title only, not the pattern.** The pattern field is full of
 *    grammatical meta-language — 动词, 名词, 短语 — that has no business counting
 *    as taught vocabulary, because an example does not use those words to say
 *    anything. Including the pattern bought exactly one extra point out of 593,
 *    which is not worth the wider hole.
 *  - **A character, not a word.** Covering the character is enough to read the
 *    sentence; it makes no claim that the compound has been taught.
 *  - **Nothing else is excused.** A unit-4 point whose example also needs 篮球
 *    (unit 5) is still unreadable, and still says so.
 */

type MetWords = Parameters<typeof usesOnlyMetVocabulary>[1];

/** Characters the heading puts in front of the learner as the point's name. */
export function taughtByTitle(point: Pick<GrammarPoint, "title">): string[] {
  const own = new Set<string>();
  for (const char of point.title ?? "") {
    if (/\p{Script=Han}/u.test(char)) own.add(char);
  }
  return [...own];
}

/**
 * The example to show for a point at a given position in the syllabus.
 *
 * Returns `null` when none is readable, so a caller can choose what to say
 * rather than silently showing something the learner cannot read.
 */
export function readableExample(
  point: Pick<GrammarPoint, "title" | "examples">,
  metWords: MetWords,
): GrammarPoint["examples"][number] | null {
  const own = taughtByTitle(point).map((hanzi) => ({ hanzi }) as unknown as MetWords[number]);
  const readable = [...metWords, ...own];
  return point.examples.find((example) => example.zh && usesOnlyMetVocabulary(example.zh, readable)) ?? null;
}
