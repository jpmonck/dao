import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { audioForKeys, parseAudioManifest, safeAudioUrl } from "./manifest";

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

describe("parseAudioManifest", () => {
  it("maps audio keys to urls", () => {
    const manifest = parseAudioManifest(
      JSON.stringify({
        generatedAt: "2026-11-28T00:00:00.000Z",
        provider: "azure",
        entries: {
          "zh:你好": { lang: "zh", text: "你好", file: "zh/aaaa.mp3", bytes: 10, voice: "v" },
          "en:hello": { lang: "en", text: "hello", file: "en/bbbb.mp3", bytes: 11, voice: "v" },
        },
      }),
    );
    assert.deepEqual(manifest, {
      "zh:你好": "/audio/zh/aaaa.mp3",
      "en:hello": "/audio/en/bbbb.mp3",
    });
  });

  it("drops unsafe entries and keeps the rest", () => {
    const manifest = parseAudioManifest(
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
    assert.deepEqual(manifest, { good: "/audio/zh/ok.mp3" });
  });

  it("never throws on a corrupt or absent manifest", () => {
    assert.deepEqual(parseAudioManifest(null), {});
    assert.deepEqual(parseAudioManifest("{not json"), {});
    assert.deepEqual(parseAudioManifest('{"entries":[]}'), {});
    assert.deepEqual(parseAudioManifest('{"entries":null}'), {});
  });
});

describe("audioForKeys", () => {
  const manifest = {
    a: "/audio/zh/a.mp3",
    b: "/audio/zh/b.mp3",
  };

  it("returns only the clips the lesson needs", () => {
    assert.deepEqual(audioForKeys(["a", "missing"], manifest), { a: "/audio/zh/a.mp3" });
  });

  it("returns undefined when nothing is generated, so the player falls back", () => {
    assert.equal(audioForKeys(["missing"], manifest), undefined);
    assert.equal(audioForKeys([], manifest), undefined);
    assert.equal(audioForKeys(["a"], {}), undefined);
  });
});
