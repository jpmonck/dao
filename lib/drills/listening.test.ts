import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

import {
  generateListening,
  gradeListening,
  LISTENING_MAX_OPTIONS,
  LISTENING_MIN_OPTIONS,
  listeningCoverage,
  type ListeningKind,
} from "./listening";
import { dialogueEntryForTurn } from "@/lib/audio/dialogue-audio";
import { getDialoguePacks } from "../content/dialogues";
import type { HskBand } from "@/content/schema";

type Band = 1 | 2 | 3 | 4 | 5 | 6 | 7;

const KINDS: ListeningKind[] = ["audio", "meaning"];

/** Every authored line, for provenance checks. */
const authored = new Map<string, Set<string>>();
for (const pack of getDialoguePacks()) {
  const lines = authored.get(String(pack.band)) ?? new Set<string>();
  for (const dialogue of pack.dialogues) {
    for (const turn of dialogue.turns) {
      lines.add(turn.hanzi);
      lines.add(turn.en);
    }
  }
  authored.set(String(pack.band), lines);
}

test("every band with dialogues can generate listening items", () => {
  for (const band of [1, 2, 3, 4, 5, 6, 7] as Band[]) {
    const coverage = listeningCoverage(band);
    assert.ok(coverage.lines >= LISTENING_MIN_OPTIONS, `band ${band} has too few lines`);

    for (const kind of KINDS) {
      const items = generateListening({ band, count: 8, seed: 3, kind });
      assert.equal(items.length, 8, `band ${band} ${kind} should produce a full set`);
    }
  }
});

test("prompts and answers are real authored dialogue lines", () => {
  for (const band of [1, 4, 7] as Band[]) {
    const allowed = authored.get(String(band));
    assert.ok(allowed);

    for (const kind of KINDS) {
      for (const item of generateListening({ band, count: 10, seed: 9, kind })) {
        assert.ok(allowed.has(item.hanzi), `${item.hanzi} is not an authored line`);
        assert.ok(allowed.has(item.en), `${item.en} is not an authored gloss`);
        assert.equal(item.band, band);
        assert.ok(item.pinyin.length > 0);
      }
    }
  }
});

test("items are answerable and never reuse an option", () => {
  for (const kind of KINDS) {
    for (const item of generateListening({ band: 3, count: 20, seed: 5, kind })) {
      assert.ok(item.options.length >= LISTENING_MIN_OPTIONS);
      assert.ok(item.options.length <= LISTENING_MAX_OPTIONS);
      assert.equal(new Set(item.options).size, item.options.length, "duplicate option");
      assert.ok(item.answerIndex >= 0 && item.answerIndex < item.options.length);

      const answer = kind === "audio" ? item.en : item.hanzi;
      assert.equal(item.options[item.answerIndex], answer);
      assert.equal(gradeListening(item, item.answerIndex), true);

      for (let index = 0; index < item.options.length; index += 1) {
        if (index === item.answerIndex) continue;
        assert.equal(gradeListening(item, index), false);
      }
      assert.equal(gradeListening(item, -1), false);
      assert.equal(gradeListening(item, 99), false);
    }
  }
});

test("the audio direction renders hanzi and the meaning direction renders English", () => {
  const audio = generateListening({ band: 2, count: 1, seed: 1, kind: "audio" })[0];
  const meaning = generateListening({ band: 2, count: 1, seed: 1, kind: "meaning" })[0];
  assert.ok(audio && meaning);

  assert.equal(audio.kind, "audio");
  assert.equal(audio.options[audio.answerIndex], audio.en);
  assert.equal(meaning.kind, "meaning");
  assert.equal(meaning.options[meaning.answerIndex], meaning.hanzi);
});

test("every listening item carries the recorded line, not just its text", () => {
  // The drill used to read every line with the browser's synthesiser, which
  // meant the learner heard their operating system rather than the course. The
  // audio is now resolved from the rendered corpus, so an item without a clip
  // is a regression rather than a fallback: the manifests and the MP3s ship in
  // the same commit as this generator.
  for (const band of [1, 2, 3, 4, 5, 6, 7] as HskBand[]) {
    const items = generateListening({ band, count: 8, seed: band * 97 + 1, kind: "audio" });
    assert.ok(items.length > 0, `band ${band} generated nothing`);
    for (const item of items) {
      assert.ok(item.audio, `band ${band}: item ${item.hanzi} has no audio`);
      assert.match(item.audio ?? "", /^\/audio\/dialogue\/[0-9a-f]{40}\.mp3$/);
      const onDisk = path.join(process.cwd(), "public", item.audio ?? "");
      assert.ok(fs.existsSync(onDisk), `missing clip ${onDisk}`);
      assert.ok(item.talker, `band ${band}: item ${item.hanzi} has no talker`);
    }
  }
});

test("the recorded clip is the line that was actually rendered", () => {
  // The manifest is keyed by `unitId#turnIndex`, so a wrong turn index would
  // hand the learner a different sentence from the one being asked about --
  // wrong audio is worse than no audio, because it is unanswerable.
  const items = generateListening({ band: 3, count: 8, seed: 5, kind: "audio" });
  for (const item of items) {
    const entry = dialogueEntryForTurn(item.unitId, item.turnIndex);
    assert.ok(entry, `no manifest entry for ${item.unitId}`);
    assert.equal(entry.text, item.hanzi, `clip text does not match ${item.hanzi}`);
    assert.equal(entry.file, item.audio);
  }
});

test("the same seed is stable and a different seed moves the set", () => {
  const once = generateListening({ band: 4, count: 6, seed: 77, kind: "audio" });
  const again = generateListening({ band: 4, count: 6, seed: 77, kind: "audio" });
  const other = generateListening({ band: 4, count: 6, seed: 78, kind: "audio" });

  const key = (items: typeof once) =>
    items.map((item) => `${item.unitId}:${item.hanzi}:${item.options.join("|")}`).join("\n");

  assert.equal(key(once), key(again));
  assert.notEqual(key(once), key(other));
});

test("degenerate requests return nothing rather than padded items", () => {
  assert.deepEqual(generateListening({ band: 1, count: 0, seed: 1, kind: "audio" }), []);
  assert.deepEqual(generateListening({ band: 1, count: -5, seed: 1, kind: "audio" }), []);
  assert.deepEqual(
    generateListening({ band: 9 as HskBand, count: 5, seed: 1, kind: "audio" }),
    [],
  );
});
