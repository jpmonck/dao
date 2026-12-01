import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import { getDialogue, getUnits } from "@/lib/content/load";

import { dialogueAudioForText } from "./dialogue-audio";

/**
 * Dialogue audio is measured, not assumed.
 *
 * The reader plays recorded clips and nothing else, so every dialogue turn
 * must resolve to a file on disk — or be named here, with the exact text that
 * has no recording. `lib/audio/dialogue-audio.test.ts` checks the manifest is
 * internally consistent; this checks the corpus the learner actually reads
 * against it. A turn that was re-worded after its clip was rendered resolves
 * to nothing, and the reader says so instead of playing the old sentence.
 */

const ROOT = process.cwd();

/**
 * Turns with no clip, measured rather than assumed. Each entry is a shortfall
 * that is waiting on a re-recording, not a mapping that was invented to hide
 * the gap.
 *
 * `hsk5-u006` turn 1 was edited after its clip was rendered: the published
 * line is 我不是要吵… while the recording says 我不是要吵架…, a different
 * sentence. The manifest still carries the old clip, and `dialogueAudioForText`
 * keys on the exact text, so the corrected line resolves to nothing. That is
 * the honest result: the alternative is audio that says something the learner
 * is not reading.
 */
const KNOWN_MISSING: ReadonlyMap<string, string> = new Map([
  ["hsk5-u006#0", "我不是要吵，可家务总是我在做。"],
]);

function publicFile(file: string): string {
  return path.join(ROOT, "public", file.replace(/^\//, ""));
}

describe("every dialogue turn has its recorded clip or a named gap", () => {
  it("resolves every turn to a file, or to a reported missing line", () => {
    let dialogues = 0;
    let turns = 0;
    let recorded = 0;
    const missing: string[] = [];
    const unreported: string[] = [];

    for (const unit of getUnits()) {
      const dialogue = getDialogue(unit.id);
      if (!dialogue) continue;
      dialogues += 1;

      dialogue.turns.forEach((turn, index) => {
        turns += 1;
        const key = `${dialogue.unitId}#${index}`;
        const file = dialogueAudioForText(dialogue.unitId, turn.hanzi);
        if (!file) {
          missing.push(key);
          if (KNOWN_MISSING.get(key) !== turn.hanzi) {
            unreported.push(`${key} ${turn.hanzi}`);
          }
          return;
        }
        recorded += 1;
        assert.ok(
          fs.existsSync(publicFile(file)),
          `${key}: ${file} is in the manifest but not on disk`,
        );
      });
    }

    assert.deepEqual(
      unreported,
      [],
      "a dialogue turn has no clip and is not in KNOWN_MISSING: re-record it, or report it there with its exact text",
    );
    assert.deepEqual(
      [...missing].sort(),
      [...KNOWN_MISSING.keys()].sort(),
      "KNOWN_MISSING and the corpus disagree; a gap was fixed or a new one appeared",
    );
    assert.equal(recorded + missing.length, turns);
    assert.ok(dialogues > 0 && turns > 0, "the corpus did not load");
  });

  it("does not hand a corrected line the recording of the sentence it replaced", () => {
    // The stale clip is real, and reachable for the old text. The corrected
    // line must not borrow it: the recording says a different sentence.
    assert.ok(
      dialogueAudioForText("hsk5-u006", "我不是要吵架，可家务总是我在做。"),
      "the pre-correction clip should still be in the manifest",
    );
    assert.equal(
      dialogueAudioForText("hsk5-u006", "我不是要吵，可家务总是我在做。"),
      null,
    );
    assert.ok(KNOWN_MISSING.has("hsk5-u006#0"));
  });

  it("never substitutes a synthesized voice for a missing clip", () => {
    // The reader is the only surface that played dialogue lines through the
    // browser. With the speech API gone, a turn with `audio: null` has no code
    // path that can voice it: the control is disabled and labelled.
    const source = fs.readFileSync(
      path.join(ROOT, "components/hsk/DialogueReader.tsx"),
      "utf8",
    );
    assert.doesNotMatch(source, /speechSynthesis|SpeechSynthesisUtterance/);
    assert.match(source, /audio: string \| null/);
    assert.match(source, /Recording not available/);
    assert.match(source, /disabled=\{!turn\.audio\}/);
  });

  it("resolves the reader's clips with the shared dialogue resolver", () => {
    // One mapping from a line to its file. A second path-mapping function in
    // the page would be free to drift from the drills and the mock papers.
    const page = fs.readFileSync(
      path.join(ROOT, "app/(app)/hsk/unit/[unitId]/page.tsx"),
      "utf8",
    );
    assert.match(page, /dialogueAudioForText\(dialogue\.unitId, turn\.hanzi\)/);
  });
});
