import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import { loadToneVoiceManifest } from "./tone-voices";
import { matchesTone, shapeMatchesTone, type ToneShape } from "./tone-shape";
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

  it("records what each take measured, so a contour regression is visible", () => {
    // A take is four clips cut from one utterance. Its `shapes` field is the
    // verdict at render time, measured on the encoded bytes the learner hears.
    // Without it, the corpus can silently drift back to a carrier whose third
    // tone never dips — which is exactly what shipped first: 11% of T3 clips
    // measured as a dip and 48% measured as a fall, so 马 sounded like 骂.
    //
    // A talker whose quartet refused to cut has no take: its clips are the bare
    // character, flagged `fallback`, and the drill declines them. That is a
    // recorded outcome, not a missing measurement, so it is exempt.
    const unrecorded: string[] = [];
    for (const syllable of [...manifest.syllables, ...(manifest.partial ?? [])]) {
      for (const talker of TONE_TALKERS) {
        const bare = syllable.words.some((word) => word.audio[talker]?.fallback);
        if (bare) continue;
        if (!syllable.takes?.[talker]) unrecorded.push(`${syllable.plain}/${talker}`);
      }
    }
    assert.deepEqual(
      unrecorded.slice(0, 8),
      [],
      `${unrecorded.length} takes have no measurement. Re-run pnpm tone:voices so the manifest records what was heard.`,
    );
  });

  it("keeps the third tone dipping in most takes", () => {
    // The floor is a ratchet, not a target: it is what the corpus measures
    // today, and it may be raised as carriers improve. It may not be lowered.
    const shapes = [...manifest.syllables, ...(manifest.partial ?? [])].flatMap((syllable) =>
      Object.values(syllable.takes ?? {}).flatMap((take) => take.shapes.split(",").filter(Boolean)),
    );
    const dips = shapes.filter((shape) => shape === "dip").length;
    const levels = shapes.filter((shape) => shape === "level").length;
    const rising = shapes.filter((shape) => shape === "rise").length;
    const falling = shapes.filter((shape) => shape === "fall").length;
    // Count each tone against its own label, using the syllable's tone order.
    let matched = 0;
    let total = 0;
    for (const syllable of [...manifest.syllables, ...(manifest.partial ?? [])]) {
      for (const take of Object.values(syllable.takes ?? {})) {
        const shapes = take.shapes.split(",").filter(Boolean);
        syllable.words.forEach((word, index) => {
          if (!shapes[index]) return;
          total += 1;
          if (matchesTone(word.tone, { shape: shapes[index] as ToneShape, rise: 0, span: 0, frames: 30, dipDepth: 0, medianHz: 0 })) {
            matched += 1;
          }
        });
      }
    }
    assert.ok(total > 0, "no takes recorded, so nothing is measured");
    const share = matched / total;
    // Measured on this corpus after carrier selection, register relabelling and
    // the octave-tracker repair: 79.9% of 6,048 clips. The floor sits just under
    // that, so a change that trades one tone's accuracy for another fails here
    // rather than in a learner's ear.
    assert.ok(
      share >= 0.78,
      `only ${(100 * share).toFixed(1)}% of recorded clips match their tone (${matched}/${total}); the corpus regressed`,
    );
    assert.ok(dips > 0, "no third tone dips anywhere in the corpus");
    assert.ok(levels > 0 && rising > 0 && falling > 0, "a whole contour family is missing");
  });

  it("keeps most third tones usable, counting the half-third tone", () => {
    // Third tone is the one that regressed hardest in the original corpus: a
    // non-final 马 was synthesised as a flat fall and measured 11% dip. It now
    // stands at 76.9% usable — 47% dip and 30% low, where `low` is the half-third
    // tone a non-final third tone genuinely is. Both count: a low level is
    // correct Chinese, and only a first tone is a high level.
    let matched = 0;
    let total = 0;
    for (const syllable of [...manifest.syllables, ...(manifest.partial ?? [])]) {
      for (const take of Object.values(syllable.takes ?? {})) {
        const shapes = take.shapes.split(",").filter(Boolean);
        syllable.words.forEach((word, index) => {
          if (word.tone !== 3 || !shapes[index]) return;
          total += 1;
          if (shapeMatchesTone(3, shapes[index])) matched += 1;
        });
      }
    }
    assert.ok(total > 0);
    const share = matched / total;
    assert.ok(
      share >= 0.75,
      `only ${(100 * share).toFixed(1)}% of recorded third tones are usable (${matched}/${total})`,
    );
  });
});
