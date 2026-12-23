import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

/**
 * Learner-facing copy must not name the implementation.
 *
 * This was reported three separate times by the person using the product: a
 * page called "The HSK Spine", a note saying "1 block did not fit", and a
 * review queue described as "FSRS". Each was correct code and each was written
 * by someone reading their own data structures. That is the failure mode, and
 * it recurs because the person writing the copy is the one person who knows
 * what the words mean.
 *
 * So the rule is executable rather than a note in a style guide:
 *
 *   - no scheduler, segmenter or graph algorithm by name (FSRS, Viterbi);
 *   - no structural metaphors that only exist in the code (spine, composer);
 *   - no arithmetic about the planner's own budget reaching the screen.
 *
 * Scanned surface: `.tsx` under `app/` and `components/` with comments blanked
 * out, because a comment naming FSRS is documentation and a string naming it is
 * a bug. Identifiers are untouched by this because every pattern below is a
 * multi-word phrase or an acronym that only ever appears in prose.
 *
 * Deliberately NOT banned, though they look similar:
 *   - "HSK band" and band numbers, which are the official syllabus's own words;
 *   - "goal", "stage" and "skill" on /atlas, where the map itself is the
 *     subject and each term is defined in the sentence next to it;
 *   - "CC-CEDICT" and "Unihan", which are citations of where the data came
 *     from — a claim about provenance, not a leak of our internals.
 */

const ROOT = new URL("../..", import.meta.url).pathname;

function walk(dir: string, found: string[] = []): string[] {
  for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const relative = `${dir}/${entry.name}`;
    if (entry.isDirectory()) walk(relative, found);
    else if (entry.name.endsWith(".tsx") && !entry.name.endsWith(".test.tsx")) {
      found.push(relative);
    }
  }
  return found;
}

/**
 * Comments blanked, positions preserved. Deliberately whitespace-preserving so a
 * future test can report a line number from the real file.
 */
function withoutComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, " "))
    .replace(/(^|\n)(\s*)\/\/[^\n]*/g, (line, lead: string) =>
      lead + " ".repeat(line.length - lead.length),
    );
}

const FILES = [...walk("app"), ...walk("components"), "lib/i18n/language-context.tsx"];

const FORBIDDEN: ReadonlyArray<{ label: string; pattern: RegExp; why: string }> = [
  {
    label: "scheduler / scoring-service internals",
    pattern: /\bscheduler\b|\bconfigured credentials\b|\bISO timestamps?\b|\bafter mount\b|\bsegmental scores\b/i,
    why: "the learner sees when a word comes back and whether their voice matched the tone shape, not the name of the thing that computed it or how the server is wired.",
  },
  {
    label: "FSRS",
    pattern: /\bFSRS\b/,
    why: "an acronym for the scheduler. Say \"spaced review\" and \"when it comes back\".",
  },
  {
    label: "Viterbi",
    pattern: /\bViterbi\b/,
    why: "the segmentation algorithm. The learner never needs its name, only that words are split correctly.",
  },
  {
    label: "spine",
    pattern: /\bHSK spine\b|\bthe spine\b|\blesson spine\b|\bspine complete\b/i,
    why: "our name for the ordered unit list. A learner sees a course, or just lessons.",
  },
  {
    label: "composer",
    pattern: /\bthe composer\b|\bcomposer produces\b|\bthe plan composer\b/i,
    why: "the module that builds a day. The learner sees a plan, not who built it.",
  },
  {
    label: "budget arithmetic",
    pattern:
      /\bdid not fit\b|\bminutes wanted\b|\bof \d+ minutes are already scheduled\b|\breal slack\b/i,
    why: "the planner's own subtraction. Say what a short day means for the learner, not the remainder.",
  },
  {
    label: "milestone identifiers",
    pattern:
      /\bMilestone\s+[a-z]+\.[a-z0-9-]+|>\s*(?:grammar|listening|reading|culture|sound|script|speaking|lexicon|writing)\.[a-z][a-z0-9-]+\b|\b(?:grammar|listening|reading|culture|sound|script|speaking|lexicon|writing)\.[a-z][a-z0-9-]+\s+(?:asks?|is|are|has|have|can|cannot|will|would|does|do|records?|counts?|says?|means?)\b/i,
    why: 'ids like "grammar.bei" and "lexicon.500" are keys in the capability graph, not names a learner has met. Use the milestone title or say what the drill measures.',
  },
  {
    label: "editorial pipeline wording",
    pattern: /\bauto-drafted\b/i,
    why: '"auto-drafted, needs review" is a note for the person maintaining the course, not for a learner reading why a sentence is built that way.',
  },
  {
    label: "research-verdict wording",
    pattern:
      /\bfalsification\b|\bnot judged\b|\bbetween the bars\b|\bcapability is absent\b|\bBrier score\b/i,
    why: 'a learner who misses a pass mark needs "not this time", not a reviewer\'s vocabulary for rejecting a hypothesis. A score in the middle writes nothing; say that in plain words.',
  },
  {
    label: "developer commands and storage keys",
    pattern:
      /\b(?:pnpm|npx)\s+[a-z:-]+|\bdao\.[a-z]+(?:\.[a-z0-9]+)+\b|\bin this checkout\b|\bnew seed\b|\bin this build\b|\b(?:HSK|course|dictionary|published|native|labelled|current)\s+corpus\b|\bcorpus\s+(?:size|coverage)\b/i,
    why: "how to record a clip, name a localStorage key, reshuffle with a seed or call the material a corpus is for the person running the build, not for a learner looking at a missing-audio notice or an exam result.",
  },
];

describe("learner-facing copy never names the implementation", () => {
  for (const rule of FORBIDDEN) {
    it(`does not say "${rule.label}"`, () => {
      const offenders = FILES.filter((file) =>
        rule.pattern.test(withoutComments(readFileSync(join(ROOT, file), "utf8"))),
      ).sort();
      assert.deepEqual(
        offenders,
        [],
        `"${rule.label}" reached the screen in these files: ${rule.why}`,
      );
    });
  }

  it("still scans a surface worth scanning", () => {
    // A gate over zero files passes and means nothing.
    assert.ok(FILES.length > 100, `only found ${FILES.length} components to scan`);
    assert.ok(
      FILES.some((file) => file.includes("study/today-view")),
      "the daily plan must be in the scanned set; it is where this started",
    );
  });

  it("keeps the review queue described in words a learner already has", () => {
    const review = withoutComments(readFileSync(join(ROOT, "app/(app)/review/page.tsx"), "utf8"));
    assert.match(review, /spaced/i, "the honest name for what it is must still be there");
    assert.doesNotMatch(review, /algorithm/i, "naming it an algorithm explains nothing");
  });
});
