import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

import {
  landingDecomposition,
  landingDialogue,
  landingTones,
} from "./try-content";

/**
 * The landing page's "start with any of these" strip is the only place an
 * anonymous visitor sees the product before deciding anything. It has no
 * screenshot and no marketing claim: it shows three pieces of real corpus
 * material. That makes it silently breakable in a way prose is not —
 *
 *  - a regenerated tone manifest could lose `ma`, and the audio column would
 *    simply disappear (handled), or worse, keep three of four tones;
 *  - a renamed reading id would fall back to a different dialogue, so the copy
 *    around it ("how much is this one") could stop being true;
 *  - a file path could point at a clip that was never rendered, so the button
 *    would look real and produce silence.
 *
 * The last one is what these tests are mostly for: the repo's rule is that a
 * missing clip is labelled as missing, never replaced with a browser voice, and
 * a landing page is the worst place to discover a 404.
 */

const ROOT = new URL("../..", import.meta.url).pathname;

function clipOnDisk(pathname: string): boolean {
  return existsSync(join(ROOT, "public", pathname.replace(/^\//, "")));
}

describe("the landing tone column", () => {
  it("shows one syllable in all four tones, in order", () => {
    const rows = landingTones();
    assert.equal(rows.length, 4, "the contrast needs all four tones or it is not a contrast");
    assert.deepEqual(
      rows.map((row) => row.tone),
      [1, 2, 3, 4],
      "tones must read in order; a shuffled column teaches nothing",
    );
    assert.deepEqual(
      rows.map((row) => row.hanzi),
      ["妈", "麻", "马", "骂"],
      "these four glosses only make sense as a set",
    );
  });

  it("points every row at a clip that was actually rendered", () => {
    for (const row of landingTones()) {
      assert.match(row.audio, /^\/audio\/tone-voices\/[a-f0-9]+\.mp3$/);
      assert.ok(
        clipOnDisk(row.audio),
        `${row.hanzi} (${row.pinyin}) points at ${row.audio}, which is not on disk; the button would look real and play silence`,
      );
    }
  });

  it("keeps a gloss a beginner can read", () => {
    for (const row of landingTones()) {
      assert.ok(row.gloss.length > 0, `${row.hanzi} has no gloss`);
      assert.doesNotMatch(
        row.gloss,
        /;/,
        `${row.hanzi} kept more than one sense, which will not fit on the line`,
      );
    }
  });

  it("yields nothing rather than three quarters of a contrast", () => {
    // A manifest with the fourth tone missing must produce no column at all.
    const partial = {
      generatedAt: "",
      provider: "",
      talkers: { one: { gender: "female", label: "One" } },
      syllables: [
        {
          plain: "ma",
          band: 1,
          words: [
            { tone: 1 as const, hanzi: "妈", pinyin: "mā", gloss: "mother", audio: { one: { file: "/a.mp3", bytes: 1 } } },
            { tone: 2 as const, hanzi: "麻", pinyin: "má", gloss: "hemp", audio: { one: { file: "/b.mp3", bytes: 1 } } },
            { tone: 3 as const, hanzi: "马", pinyin: "mǎ", gloss: "horse", audio: { one: { file: "/c.mp3", bytes: 1 } } },
          ],
        },
      ],
    };
    assert.deepEqual(landingTones(partial), []);
  });

  it("yields nothing when the syllable is absent", () => {
    const empty = {
      generatedAt: "",
      provider: "",
      talkers: {},
      syllables: [],
    };
    assert.deepEqual(landingTones(empty), []);
  });
});

describe("the landing dialogue column", () => {
  it("is the real transaction, not a sample of convenience", () => {
    const dialogue = landingDialogue();
    assert.ok(dialogue, "the column must resolve or the section loses a column");
    assert.equal(dialogue.id, "hsk1-u016");
    assert.match(dialogue.turns[0]!.hanzi, /多少钱/);
    assert.match(dialogue.turns[1]!.hanzi, /块/);
  });

  it("carries the hanzi, the pinyin and the meaning for every turn", () => {
    for (const turn of landingDialogue()!.turns) {
      assert.match(turn.hanzi, /\p{Script=Han}/u, "a turn with no hanzi is not a turn");
      assert.ok(turn.pinyin.length > 0, `${turn.hanzi} has no pinyin`);
      assert.ok(turn.en.length > 0, `${turn.hanzi} has no meaning`);
    }
  });

  it("shows at most three turns, because four is a wall", () => {
    assert.ok(landingDialogue()!.turns.length <= 3);
  });
});

describe("the landing character column", () => {
  it("shows a real decomposition of a character the first unit teaches", () => {
    const graph = landingDecomposition();
    assert.ok(graph);
    assert.equal(graph.hanzi, "好");
    assert.deepEqual(
      graph.components.map((part) => part.char),
      ["女", "子"],
    );
    assert.equal(graph.components[0]!.gloss, "female");
  });

  it("does not claim a meaning the corpus does not give", () => {
    assert.equal(landingDecomposition()!.gloss, "good");
  });
});
