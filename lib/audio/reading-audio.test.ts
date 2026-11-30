import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  castReadingTalker,
  parseReadingAudioManifest,
  parseReadingSentenceKey,
  readingAudioForItem,
  readingSentenceKey,
  readingSentences,
  resolveReadingSentenceAudio,
  type ReadingAudioManifest,
} from "./reading-audio";
import { DIALOGUE_TALKERS } from "./dialogue-audio";

/**
 * The reading audio contract is shared by four callers that must not drift: the
 * generator, the coverage gate, the reader and the tests. These tests pin the
 * splitter and the key so a clip cannot be generated under one address and
 * demanded under another.
 */

function manifestWith(entries: ReadingAudioManifest["entries"]): ReadingAudioManifest {
  return { generatedAt: "2026-01-01T00:00:00.000Z", provider: "test", talkers: {}, entries };
}

const validFile = `/audio/reading/${"a".repeat(40)}.mp3`;

describe("reading sentence splitting", () => {
  it("splits on terminal punctuation and keeps the mark", () => {
    assert.deepEqual(readingSentences("今天下雨。我们回家。"), ["今天下雨。", "我们回家。"]);
  });

  it("keeps commas, colons and semicolons inside one sentence", () => {
    assert.deepEqual(
      readingSentences("他说：慢慢吃饭，可以更健康；慢慢走路，可以看见小花。"),
      ["他说：慢慢吃饭，可以更健康；慢慢走路，可以看见小花。"],
    );
  });

  it("keeps closing quotes and consecutive marks with the sentence", () => {
    assert.deepEqual(readingSentences("“多少钱？” “三十块。”"), ["“多少钱？”", "“三十块。”"]);
    assert.deepEqual(readingSentences("等等……"), ["等等……"]);
  });

  it("treats an unterminated tail as its own sentence", () => {
    assert.deepEqual(readingSentences("第一句。没有句号的结尾"), ["第一句。", "没有句号的结尾"]);
    assert.deepEqual(readingSentences("   "), []);
  });
});

describe("reading sentence keys", () => {
  it("round-trips an item and sentence index", () => {
    const key = readingSentenceKey("rd-b3-01", 2);
    assert.equal(key, "rd-b3-01#2");
    assert.deepEqual(parseReadingSentenceKey(key), { itemId: "rd-b3-01", sentenceIndex: 2 });
  });

  it("rejects malformed keys", () => {
    assert.equal(parseReadingSentenceKey("no-sentence-index"), null);
    assert.equal(parseReadingSentenceKey("#1"), null);
    assert.equal(parseReadingSentenceKey("rd-b3-01#x"), null);
    assert.equal(parseReadingSentenceKey("rd-b3-01#-1"), null);
    assert.equal(parseReadingSentenceKey("a#b#1"), null);
  });
});

describe("reading casting", () => {
  it("is deterministic and uses only the dialogue roster", () => {
    const voices = new Set(DIALOGUE_TALKERS.map((talker) => talker.voice));
    for (const itemId of ["rd-b1-01", "rd-b2-07", "rd-b4-06"]) {
      const first = castReadingTalker(itemId);
      assert.equal(castReadingTalker(itemId).voice, first.voice);
      assert.ok(voices.has(first.voice), `${first.voice} is not on the roster`);
    }
  });

  it("varies across the library instead of using one narrator", () => {
    const voices = new Set(
      Array.from({ length: 50 }, (_, index) => castReadingTalker(`rd-b1-${index}`).voice),
    );
    assert.ok(voices.size > 1, "expected more than one talker across the library");
  });
});

describe("reading audio manifest", () => {
  it("parses a valid entry and resolves it", () => {
    const manifest = parseReadingAudioManifest(
      JSON.stringify({
        generatedAt: "2026-01-01T00:00:00.000Z",
        provider: "test",
        talkers: { "zh-CN-XiaoxiaoNeural": { gender: "female", label: "Xiaoxiao" } },
        entries: {
          "rd-b1-01#0": {
            lang: "zh",
            text: "商店上午八点开门。",
            file: validFile,
            bytes: 1234,
            voice: "zh-CN-XiaoxiaoNeural",
            talker: "xiaoxiao",
          },
        },
      }),
    );

    assert.equal(Object.keys(manifest.entries).length, 1);
    assert.equal(resolveReadingSentenceAudio("rd-b1-01", 0, manifest), validFile);
    assert.equal(resolveReadingSentenceAudio("rd-b1-01", 1, manifest), null);
  });

  it("rejects a bad file path, key or entry shape instead of trusting it", () => {
    const manifest = parseReadingAudioManifest(
      JSON.stringify({
        entries: {
          "rd-b1-01#0": { text: "x", file: "/etc/passwd", bytes: 1, voice: "v", talker: "t" },
          "rd-b1-01#1": { text: "x", file: validFile, bytes: -1, voice: "v", talker: "t" },
          "rd-b1-01#2": { text: "", file: validFile, bytes: 1, voice: "v", talker: "t" },
          "rd-b1-01#bad": { text: "x", file: validFile, bytes: 1, voice: "v", talker: "t" },
          "rd-b1-01#3": { text: "x", file: validFile, bytes: 1, voice: "v", talker: "t" },
        },
      }),
    );

    assert.deepEqual(Object.keys(manifest.entries), ["rd-b1-01#3"]);
  });

  it("never throws on absent or corrupt JSON", () => {
    assert.deepEqual(parseReadingAudioManifest(null).entries, {});
    assert.deepEqual(parseReadingAudioManifest("{not json").entries, {});
    assert.deepEqual(parseReadingAudioManifest("[]").entries, {});
  });

  it("reports missing sentences rather than inventing a file", () => {
    const manifest = manifestWith({
      "rd-b1-01#0": {
        lang: "zh",
        text: "第一句。",
        file: validFile,
        bytes: 100,
        voice: "zh-CN-XiaoxiaoNeural",
        talker: "xiaoxiao",
      },
    });

    const resolution = readingAudioForItem("rd-b1-01", 2, manifest);
    assert.deepEqual(resolution.files, [validFile, null]);
    assert.equal(resolution.missing, 1);
    assert.equal(resolution.label, castReadingTalker("rd-b1-01").label);
  });
});
