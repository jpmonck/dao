import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getCharacters, getUnits, getWordsForUnit } from "@/lib/content/load";

import {
  audioForKeys,
  audioIndex,
  audioUrlForKey,
  localClipExists,
  parseAudioManifest,
  resolveAudioUrl,
  safeAudioUrl,
  safeBase,
  type AudioIndex,
} from "./manifest";

describe("safeAudioUrl", () => {
  it("accepts both shapes a manifest can carry", () => {
    assert.equal(safeAudioUrl("zh/0123456789abcdef.mp3"), "/audio/zh/0123456789abcdef.mp3");
    assert.equal(safeAudioUrl("en/abc.mp3"), "/audio/en/abc.mp3");
    // What `pnpm audio:generate` actually writes.
    assert.equal(safeAudioUrl("/audio/zh/abc.mp3"), "/audio/zh/abc.mp3");
  });

  it("rejects anything that is not a relative clip in the audio tree", () => {
    assert.equal(safeAudioUrl("../secrets.mp3"), null);
    assert.equal(safeAudioUrl("/etc/passwd.mp3"), null);
    assert.equal(safeAudioUrl("zh/../../x.mp3"), null);
    assert.equal(safeAudioUrl("/audio/zh/../../x.mp3"), null);
    assert.equal(safeAudioUrl("/audio//evil.example/x.mp3"), null);
    assert.equal(safeAudioUrl("https://evil.example/x.mp3"), null);
    assert.equal(safeAudioUrl("zh/x.wav"), null);
    assert.equal(safeAudioUrl("zh/x.mp3?x=1"), null);
    assert.equal(safeAudioUrl("fr/x.mp3"), null);
    assert.equal(safeAudioUrl(42), null);
    assert.equal(safeAudioUrl(null), null);
  });
});

describe("safeBase", () => {
  it("accepts an https origin and normalises a trailing slash", () => {
    assert.equal(
      safeBase("https://x.public.blob.vercel-storage.com/"),
      "https://x.public.blob.vercel-storage.com",
    );
    assert.equal(
      safeBase("https://x.public.blob.vercel-storage.com"),
      "https://x.public.blob.vercel-storage.com",
    );
  });

  it("rejects anything that is not a bare https origin", () => {
    assert.equal(safeBase("http://x.example"), "");
    assert.equal(safeBase("https://x.example/audio"), "");
    assert.equal(safeBase("https://x.example?x=1"), "");
    assert.equal(safeBase("//x.example"), "");
    assert.equal(safeBase("javascript:alert(1)"), "");
    assert.equal(safeBase(12), "");
    assert.equal(safeBase(""), "");
  });
});

describe("parseAudioManifest", () => {
  it("maps audio keys to urls and carries the base", () => {
    const index = parseAudioManifest(
      JSON.stringify({
        generatedAt: "2026-11-28T00:00:00.000Z",
        provider: "azure",
        base: "https://store.public.blob.vercel-storage.com",
        entries: {
          "zh:你好": { lang: "zh", text: "你好", file: "zh/aaaa.mp3", bytes: 10, voice: "v" },
          "en:hello": { lang: "en", text: "hello", file: "en/bbbb.mp3", bytes: 11, voice: "v" },
        },
      }),
    );
    assert.equal(index.base, "https://store.public.blob.vercel-storage.com");
    assert.deepEqual(index.entries, {
      "zh:你好": "/audio/zh/aaaa.mp3",
      "en:hello": "/audio/en/bbbb.mp3",
    });
  });

  it("drops unsafe entries and keeps the rest", () => {
    const index = parseAudioManifest(
      JSON.stringify({
        entries: {
          good: { file: "zh/ok.mp3" },
          traversal: { file: "../../etc/passwd.mp3" },
          wrongType: { file: 12 },
          missing: {},
          nullish: null,
        },
      }),
    );
    assert.deepEqual(index.entries, { good: "/audio/zh/ok.mp3" });
    assert.equal(index.base, "");
  });

  it("never throws on a corrupt or absent manifest", () => {
    const empty = { base: "", entries: {}, durations: {} };
    assert.deepEqual(parseAudioManifest(null), empty);
    assert.deepEqual(parseAudioManifest("{not json"), empty);
    assert.deepEqual(parseAudioManifest('{"entries":[]}'), empty);
    assert.deepEqual(parseAudioManifest('{"entries":null}'), empty);
    assert.deepEqual(parseAudioManifest("null"), empty);
  });

  it("keeps a clip's measured length, and drops nonsense ones", () => {
    const index = parseAudioManifest(
      JSON.stringify({
        entries: {
          a: { file: "/audio/zh/a.mp3", durationMs: 1392 },
          b: { file: "/audio/zh/b.mp3" },
          c: { file: "/audio/zh/c.mp3", durationMs: Number.NaN },
          d: { file: "/audio/zh/d.mp3", durationMs: -5 },
          e: { file: "/audio/zh/e.mp3", durationMs: 900_000 },
          f: { file: "/audio/zh/f.mp3", durationMs: 1200.4 },
        },
      }),
    );
    assert.deepEqual(index.durations, { a: 1392, f: 1200 });
    assert.ok("a" in index.entries);
  });

  it("records no length for an entry whose audio was rejected", () => {
    // The URL guard already refuses this file; its duration must not survive as
    // a schedule for a clip that will never play.
    const index = parseAudioManifest(
      JSON.stringify({
        entries: { bad: { file: "https://evil.example/x.mp3", durationMs: 1000 } },
      }),
    );
    assert.deepEqual(index.durations, {});
    assert.deepEqual(index.entries, {});
  });
});

describe("resolveAudioUrl", () => {
  it("prefixes a remote base and leaves same-origin paths alone", () => {
    assert.equal(
      resolveAudioUrl("/audio/zh/a.mp3", "https://store.example.com"),
      "https://store.example.com/audio/zh/a.mp3",
    );
    assert.equal(resolveAudioUrl("/audio/zh/a.mp3", ""), "/audio/zh/a.mp3");
  });
});

describe("audioForKeys", () => {
  const local: AudioIndex = {
    base: "",
    entries: { a: "/audio/zh/a.mp3", b: "/audio/zh/b.mp3" },
    durations: {},
  };
  const remote: AudioIndex = { ...local, base: "https://store.example.com" };

  it("returns only the clips the lesson needs", () => {
    assert.deepEqual(audioForKeys(["a", "missing"], local), { a: "/audio/zh/a.mp3" });
  });

  it("resolves to the configured origin when the clips live in storage", () => {
    assert.deepEqual(audioForKeys(["a"], remote), {
      a: "https://store.example.com/audio/zh/a.mp3",
    });
  });

  it("returns undefined when nothing is generated, so the player falls back", () => {
    assert.equal(audioForKeys(["missing"], local), undefined);
    assert.equal(audioForKeys([], local), undefined);
    assert.equal(audioForKeys(["a"], { base: "", entries: {}, durations: {} }), undefined);
  });
});

describe("single-clip lookup", () => {
  const index: AudioIndex = {
    base: "",
    entries: { w00001: "/audio/zh/a.mp3" },
    durations: {},
  };

  it("returns the clip for one key, for pages that render one word", () => {
    assert.equal(audioUrlForKey("w00001", index), "/audio/zh/a.mp3");
  });

  it("returns null rather than an empty string so the caller can fall back", () => {
    assert.equal(audioUrlForKey("w99999", index), null);
    assert.equal(audioUrlForKey(undefined, index), null);
    assert.equal(audioUrlForKey(null, index), null);
    assert.equal(audioUrlForKey("", index), null);
  });
});

describe("every word has a clip", () => {
  /**
   * The unit page, the vocabulary pages and the review deck show words the
   * lesson does not drill — 3,024 of 10,940 at the time this was written. Those
   * surfaces used browser speech, which on a machine without a Mandarin voice
   * reads hanzi in English. The syllabus now records every word, and this gate
   * keeps it that way: a new word without a clip fails here rather than being
   * discovered by a learner whose flashcard makes no sound.
   */
  it("resolves every syllabus word's audio key, on disk", () => {
    const index = audioIndex();
    if (Object.keys(index.entries).length === 0) return; // checkout with no audio at all
    const missing: string[] = [];
    const seen = new Set<string>();
    for (const unit of getUnits()) {
      for (const word of getWordsForUnit(unit.id)) {
        if (seen.has(word.id)) continue;
        seen.add(word.id);
        const url = audioUrlForKey(word.audioKey, index);
        if (!url) missing.push(`${word.id} ${word.hanzi}`);
        else if (!index.base && !localClipExists(url)) missing.push(`${word.id} ${word.hanzi} (no file)`);
      }
    }
    assert.deepEqual(missing.slice(0, 10), []);
  });
});

describe("every character has a clip", () => {
  /**
   * The character page is where a character is met on its own, before any word
   * that contains it, and it had no recorded audio: 3,088 characters fell back
   * to browser speech. Most character clips are the same sound as the
   * one-syllable word for them, so only the `c<codepoint>` key was missing.
   */
  it("resolves every syllabus character's audio key, on disk", () => {
    const index = audioIndex();
    if (Object.keys(index.entries).length === 0) return;
    const missing: string[] = [];
    for (const character of getCharacters()) {
      const url = audioUrlForKey(character.audioKey, index);
      if (!url) missing.push(`${character.id} ${character.hanzi}`);
      else if (!index.base && !localClipExists(url)) missing.push(`${character.id} ${character.hanzi} (no file)`);
    }
    assert.deepEqual(missing.slice(0, 10), []);
  });
});
