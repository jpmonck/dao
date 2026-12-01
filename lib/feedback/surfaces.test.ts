import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const ROOT = new URL("../../", import.meta.url);

/**
 * A curated ratchet, not auto-discovery.
 *
 * Every surface the learner can study has to expose the capture control. The
 * cheap, honest version is a list: adding a surface means adding a line here.
 * It catches removal; it cannot invent a new route, and pretending otherwise
 * would need brittle AST scans that fail on a refactor without a real bug.
 */
const SURFACES: Array<[path: string, marker: string]> = [
  ["components/drills/GrammarDrill.tsx", "FeedbackFlag"],
  ["components/drills/ListeningDrill.tsx", "FeedbackFlag"],
  ["components/drills/DictationDrill.tsx", "FeedbackFlag"],
  ["components/drills/RecognitionDrill.tsx", "FeedbackFlag"],
  ["components/drills/DecompositionDrill.tsx", "FeedbackFlag"],
  ["components/drills/TonePairDrill.tsx", "FeedbackFlag"],
  ["components/drills/ToneVoiceDrill.tsx", "FeedbackFlag"],
  ["components/drills/SpeakingDrill.tsx", "FeedbackFlag"],
  ["components/reading/ReadingText.tsx", "FeedbackFlag"],
  ["components/reading/ReadingQueue.tsx", "FeedbackFlag"],
  ["components/exam/ExamRunner.tsx", "FeedbackFlag"],
  ["components/exam/ExamHomePanels.tsx", "FeedbackFlag"],
  ["components/hsk/DialogueReader.tsx", "FeedbackFlag"],
  ["components/lesson-content.tsx", "FeedbackFlag"],
  ["app/(app)/hsk/unit/[unitId]/page.tsx", "FeedbackFlag"],
  ["app/(app)/lesson/[id]/page.tsx", "FeedbackFlag"],
  ["app/(app)/speaking/SpeakingLoop.tsx", "FeedbackFlag"],
  ["app/(app)/drills/tone/first/page.tsx", "FeedbackFlag"],
  // These two compose a surface that contains the control, rather than
  // importing it directly.
  ["app/(app)/read/page.tsx", "ReadingQueue"],
  ["app/(app)/immerse/page.tsx", "ReadingQueue"],
];

test("every study surface still renders a capture affordance", () => {
  assert.ok(SURFACES.length >= 19, "the curated surface list shrank unexpectedly");
  for (const [path, marker] of SURFACES) {
    const source = readFileSync(new URL(path, ROOT), "utf8");
    assert.ok(
      source.includes(marker),
      `${path} no longer includes ${marker}; a learner cannot flag this surface`,
    );
  }
});
