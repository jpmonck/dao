import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import {
  DIALOGUE_TALKERS,
  dialogueManifestTalkers,
  dialogueTurnKey,
  loadDialogueAudioManifest,
  parseDialogueTurnKey,
  resolveDialogueTurnAudio,
  type DialogueAudioEntry,
} from "./dialogue-audio";

const ROOT = process.cwd();

function localPath(file: string): string {
  return path.join(ROOT, "public", file.replace(/^\//, ""));
}

function entriesByUnit(
  entries: Record<string, DialogueAudioEntry>,
): Map<string, DialogueAudioEntry[]> {
  const byUnit = new Map<string, DialogueAudioEntry[]>();
  for (const [key, entry] of Object.entries(entries)) {
    const parsed = parseDialogueTurnKey(key);
    assert.ok(parsed, `manifest key "${key}" must be "<unitId>#<turnIndex>"`);
    const list = byUnit.get(parsed.unitId);
    if (list) list.push(entry);
    else byUnit.set(parsed.unitId, [entry]);
  }
  return byUnit;
}

describe("dialogue audio manifest", () => {
  it("parses with the dialogue corpus rendered and a talker roster", () => {
    const manifest = loadDialogueAudioManifest();

    assert.equal(typeof manifest.generatedAt, "string");
    assert.ok(manifest.generatedAt.length > 0, "manifest has no generatedAt");
    assert.ok(manifest.provider.length > 0, "manifest has no provider");
    assert.ok(Object.keys(manifest.talkers).length > 0, "manifest has no talkers");

    const keys = Object.keys(manifest.entries);
    assert.ok(keys.length > 0, "manifest has no entries; run generate-dialogue-audio");

    for (const [key, entry] of Object.entries(manifest.entries)) {
      const parsed = parseDialogueTurnKey(key);
      assert.ok(parsed, `bad manifest key "${key}"`);
      assert.equal(key, dialogueTurnKey(parsed.unitId, parsed.turnIndex));
      assert.equal(entry.lang, "zh");
      assert.ok(entry.text.length > 0, `${key}: empty text`);
      assert.match(entry.file, /^\/audio\/dialogue\/[a-f0-9]{40}\.mp3$/);
      assert.ok(entry.bytes > 0, `${key}: non-positive bytes`);
      assert.ok(entry.voice.length > 0, `${key}: no voice`);
      assert.ok(entry.talker.length > 0, `${key}: no talker`);
      assert.ok(entry.speaker === "A" || entry.speaker === "B");
      assert.ok(
        manifest.talkers[entry.voice],
        `${key}: voice ${entry.voice} is missing from the talker roster`,
      );
    }
  });

  it("points every entry at a file that exists on disk", () => {
    const manifest = loadDialogueAudioManifest();

    for (const [key, entry] of Object.entries(manifest.entries)) {
      const file = localPath(entry.file);
      assert.ok(fs.existsSync(file), `${key}: missing ${entry.file}`);
      assert.ok(fs.statSync(file).isFile(), `${key}: ${entry.file} is not a file`);
      assert.ok(fs.statSync(file).size > 0, `${key}: ${entry.file} is empty`);
    }
  });

  it("gives each dialogue's two speakers different voices", () => {
    const manifest = loadDialogueAudioManifest();
    const byUnit = entriesByUnit(manifest.entries);

    for (const [unitId, entries] of byUnit) {
      const voiceSets: Record<"A" | "B", Set<string>> = {
        A: new Set(),
        B: new Set(),
      };
      for (const entry of entries) voiceSets[entry.speaker].add(entry.voice);

      // A monologue has nothing to distinguish; a dialogue must not have one
      // talker reading both sides.
      if (voiceSets.A.size === 0 || voiceSets.B.size === 0) continue;

      for (const aVoice of voiceSets.A) {
        assert.ok(
          !voiceSets.B.has(aVoice),
          `${unitId}: voice ${aVoice} is used for both speaker A and speaker B`,
        );
      }

      // The generator also promises a stable (talker, speaker) pairing: a
      // different voice for A and B, not a per-turn shuffle.
      assert.equal(voiceSets.A.size, 1, `${unitId}: speaker A changes voice mid-dialogue`);
      assert.equal(voiceSets.B.size, 1, `${unitId}: speaker B changes voice mid-dialogue`);
    }
  });

  it("exposes at least six distinct talkers across the corpus", () => {
    const manifest = loadDialogueAudioManifest();
    const voices = new Set(Object.values(manifest.entries).map((entry) => entry.voice));

    assert.ok(DIALOGUE_TALKERS.length >= 6, "roster has fewer than six voices");
    assert.ok(voices.size >= 6, `only ${voices.size} talker(s) appear in the manifest`);
    assert.ok(
      Object.keys(manifest.talkers).length >= 6,
      "manifest roster has fewer than six voices",
    );
    assert.ok(dialogueManifestTalkers(manifest).length >= 6);
  });

  it("resolves a sampled turn to its file", () => {
    const manifest = loadDialogueAudioManifest();
    const [key] = Object.keys(manifest.entries);
    assert.ok(key, "manifest has no entries");

    const parsed = parseDialogueTurnKey(key);
    assert.ok(parsed);
    assert.equal(
      resolveDialogueTurnAudio(parsed.unitId, parsed.turnIndex, manifest),
      manifest.entries[key].file,
    );
    assert.equal(resolveDialogueTurnAudio("no-such-unit", 0, manifest), null);
  });
});
