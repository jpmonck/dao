import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import { loadToneVoiceManifest } from "./tone-voices";
import { buildMinimalPairIndex } from "../drills/minimal-pairs";
import { indexRecorded } from "../drills/tone-pair-audio";

/**
 * The manifest must list the audio that is already on disk.
 *
 * `generate-tone-voices.ts` writes one file per tone per talker and then writes
 * the manifest last, so a run that is interrupted leaves the clips behind and
 * the manifest behind them. That happened: 6,048 clips were fully rendered, the
 * manifest listed 17 quartets, and the tone drill quietly fell back to the
 * browser voice for six of the seven bands — band 2 played 3 of its 10 prompts
 * from a recording.
 *
 * Nothing failed. The drill is honest about the fallback, so the app looked
 * correct while the audio it had paid for went unused. This is the guard: every
 * syllable the pair drill can ask about, and every tone it can offer, must be
 * present in the manifest with all six voices.
 */

const TONE_TALKERS = ["xiaoshuang", "xiaoxiao", "xiaozhen", "xiaorui", "yunxi", "yunhao"];

describe("tone voice manifest", () => {
  const manifest = loadToneVoiceManifest();
  const recorded = indexRecorded(manifest);

  it("has six talkers defined", () => {
    for (const id of TONE_TALKERS) {
      assert.ok(manifest.talkers[id], `talker ${id} is missing from the manifest`);
    }
  });

  it("lists every syllable the one-syllable drill can ask about", () => {
    const missing: string[] = [];
    for (const [plain, items] of buildMinimalPairIndex()) {
      const tones = items.filter((item) => item.tones.length === 1);
      if (tones.length === 0) continue;
      if (!recorded.syllables.has(plain)) missing.push(plain);
    }
    assert.deepEqual(
      missing,
      [],
      `${missing.length} syllables with recorded audio are absent from the manifest: ${missing
        .slice(0, 8)
        .join(", ")}. Re-run pnpm tone:voices to rewrite the manifest.`,
    );
  });

  it("has a playable clip for every tone it can offer", () => {
    const missing: string[] = [];
    for (const [plain, items] of buildMinimalPairIndex()) {
      const syllable = recorded.syllables.get(plain);
      if (!syllable) continue;
      const tones = new Set(
        items
          .filter((item) => item.tones.length === 1)
          .map((item) => item.tones[0])
          .filter((tone) => tone >= 1 && tone <= 4),
      );
      for (const tone of tones) {
        const word = syllable.words.find((entry) => entry.tone === tone);
        if (!word) {
          missing.push(`${plain}:${tone} no entry`);
          continue;
        }
        for (const talker of TONE_TALKERS) {
          const clip = word.audio[talker];
          if (!clip || !clip.file) missing.push(`${plain}:${tone} ${talker}`);
        }
      }
    }
    assert.deepEqual(
      missing.slice(0, 8),
      [],
      `${missing.length} tone clips are missing, so the drill falls back to a system voice mid-set`,
    );
  });

  it("points at files that exist, so a missing clip is not a silent 404", () => {
    const absent: string[] = [];
    for (const syllable of [...manifest.syllables, ...(manifest.partial ?? [])]) {
      for (const word of syllable.words) {
        for (const talker of TONE_TALKERS) {
          const clip = word.audio[talker];
          if (!clip || !clip.file) continue;
          const file = path.join(process.cwd(), "public", clip.file.replace(/^\//, ""));
          if (!fs.existsSync(file)) absent.push(clip.file);
          if (absent.length >= 8) break;
        }
        if (absent.length >= 8) break;
      }
      if (absent.length >= 8) break;
    }
    assert.deepEqual(absent, [], `audio in the manifest is not on disk: ${absent.join(", ")}`);
  });
});
