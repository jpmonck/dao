import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

import { ATLAS_EVIDENCE_KEY, readEvidence, recordedReadingCompletion, recordReadingCompletion } from "@/lib/atlas/evidence";
import { auditReadingCoverage } from "@/lib/audio/coverage";
import {
  loadReadingAudioManifest,
  readingSentenceKey,
  readingSentences,
} from "@/lib/audio/reading-audio";
import type { HskBand } from "@/content/schema";
import { EXTENSIVE_COVERAGE, USABLE_COVERAGE } from "@/lib/reading/coverage";
import { rankReading, readText } from "@/lib/reading/corpus";
import { libraryBandCounts, libraryCount, libraryItems } from "@/lib/reading/library";
import { READING_BANDS } from "@/lib/reading/shared";

/**
 * The library is the part of the corpus that was authored *to* a band, so its
 * comprehensibility is a claim the repository has to keep making good on. These
 * tests pin the two claims the reader sees: every shipped item clears 95% at the
 * band it declares, and finishing one writes idempotent evidence.
 */

const ROOT = process.cwd();

/**
 * The floor. Raising an item's band without rewriting it breaks this, by design.
 * Bands 5–7 reached fifty each first, because a learner climbing past Band 4
 * runs out of graded input. Bands 1–4 then caught up: a beginner spends their
 * first months in those bands, and 3,000 characters of graded reading is a few
 * hours, not the volume that makes reading comfortable. Band 7 then took the
 * chengyu corpus: ten four-character idioms told as stories, the first
 * classical-register reading in the library.
 *
 * Every band then went to sixty, because sixty is what a band stops being thin
 * at: a learner reading one text a day for two months without repeating a piece.
 * Band 7 kept going to seventy, since the top of the climb had no genres at all
 * — no interview, no news item, no letter — and register is what the top bands
 * read *for*.
 */
const LIBRARY_FLOOR = 430;

/** Per-band minimums. Growth is fine; losing a band is not. */
const BAND_FLOORS: Record<number, number> = {
  1: 60,
  2: 60,
  3: 60,
  4: 60,
  5: 60,
  6: 60,
  7: 70,
};

function source(relative: string): string {
  return readFileSync(join(ROOT, relative), "utf8");
}

class MemoryStorage implements Storage {
  private map = new Map<string, string>();

  get length(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
  }

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

describe("graded reading library", () => {
  it("can only grow: the ratchet holds at the count we shipped", () => {
    assert.ok(
      libraryCount() >= LIBRARY_FLOOR,
      `library has ${libraryCount()} items, below the ${LIBRARY_FLOOR}-item floor`,
    );
  });

  it("covers the bands it was authored for", () => {
    const byBand = libraryBandCounts();
    // Bands 1–4 were the first graded library. Bands 5–7 are authored now, so
    // a band losing its items (or never gaining them) fails here rather than
    // quietly leaving the top of the climb with unit dialogues only.
    for (const band of [1, 2, 3, 4, 5, 6, 7]) {
      assert.ok(byBand.has(band), `no graded item at HSK ${band}`);
      assert.ok(
        (byBand.get(band) ?? 0) >= BAND_FLOORS[band]!,
        `HSK ${band} has ${byBand.get(band) ?? 0} items, below its ${BAND_FLOORS[band]} floor`,
      );
    }
  });

  it("carries the chengyu corpus: idiom, story, and the four characters explained", () => {
    const idioms = libraryItems().filter((item) => item.genre === "chengyu");
    assert.ok(idioms.length >= 10, `only ${idioms.length} chengyu items`);
    for (const item of idioms) {
      assert.equal(item.band, 7, `${item.id} is a chengyu outside HSK 7`);
      // A chengyu item is a story *plus* the explanation. The idiom appears in
      // the final paragraph, which is the one that says what it means.
      const closing = item.paragraphs.at(-1) ?? "";
      assert.ok(closing.includes(item.title), `${item.id} never restates its idiom`);
      assert.ok(/的意思是/.test(closing), `${item.id} does not gloss its idiom`);
      // The note is where the four characters are taken apart; without it the
      // item is a story with a strange word at the end.
      assert.ok(item.notes?.includes("Chengyu"), `${item.id} has no chengyu note`);
      for (const character of item.title) {
        assert.ok(item.notes!.includes(character), `${item.id} note skips ${character}`);
      }
    }
  });

  it("keeps every band extensive, not merely usable", () => {
    // Bands 5–7 were written to clear the syllabus outright. Bands 1–4 now have
    // fifty items each, and nearly all of them clear 98% too — a beginner's
    // input should be extensive reading, not a vocabulary exercise with a story
    // attached. A handful of the original 50 sit at 96–98%; that is why the
    // floor is 45 rather than 50.
    for (const band of [1, 2, 3, 4, 5, 6, 7]) {
      const { queue, study } = rankReading(band);
      const extensive = [...queue, ...study].filter(
        (text) => text.coverage.ratio >= EXTENSIVE_COVERAGE,
      );
      assert.ok(
        extensive.length >= 45,
        `HSK ${band} has only ${extensive.length} extensive items (floor 45)`,
      );
    }
  });

  it("clears 95% at the band every item declares", () => {
    const failures: string[] = [];
    for (const item of libraryItems()) {
      const { queue, study } = rankReading(item.band);
      const measured = [...queue, ...study].find((text) => text.id === item.id);
      assert.ok(measured, `${item.id} is missing from the ranked corpus`);
      if (measured.coverage.ratio < USABLE_COVERAGE) {
        failures.push(
          `${item.id} declares HSK ${item.band} but measures ${(measured.coverage.ratio * 100).toFixed(1)}%`,
        );
      }
      assert.ok(
        queue.some((text) => text.id === item.id),
        `${item.id} clears its floor but is not queued`,
      );
    }
    assert.deepEqual(failures, []);
  });

  it("says the same coverage on the text page as in the queue", () => {
    for (const item of libraryItems()) {
      const view = readText(item.id, item.band);
      assert.ok(view, `${item.id} should open at band ${item.band}`);
      const { queue, study } = rankReading(item.band);
      const measured = [...queue, ...study].find((text) => text.id === item.id);
      assert.ok(measured);
      assert.equal(view.coverage.ratio.toFixed(4), measured.coverage.ratio.toFixed(4));
    }
  });

  it("is prose a person would read: unique ids, real settings, a sane length", () => {
    const ids = new Set<string>();
    for (const item of libraryItems()) {
      assert.ok(!ids.has(item.id), `duplicate library id ${item.id}`);
      ids.add(item.id);
      assert.ok(item.title.trim().length > 0, `${item.id} has no title`);
      assert.ok(item.setting.trim().length > 0, `${item.id} has no setting`);
      assert.ok(item.genre.trim().length > 0, `${item.id} has no genre`);
      assert.ok(item.en.trim().length > 0, `${item.id} has no translation`);
      const characters = [...item.paragraphs.join("")].filter((character) =>
        /[\u4e00-\u9fff]/.test(character),
      ).length;
      assert.ok(characters >= 40, `${item.id} is only ${characters} characters`);
      assert.ok(characters <= 400, `${item.id} is ${characters} characters, too long for this pass`);
    }
  });

  it("reads as a single telling: no sentence or clause block appears twice", () => {
    // Several readings were edited by appending a revised closing paragraph
    // without removing the one it replaced, and the duplicate was spoken
    // aloud. A reader meeting the same sentence twice in a short piece hears
    // a stutter, not emphasis.
    const repeated: string[] = [];
    for (const item of libraryItems()) {
      const zh = item.paragraphs
        .join("")
        .split(/(?<=[。！？”])/)
        .map((sentence) => sentence.trim())
        .filter((sentence) => sentence.length > 10);
      const seenZh = new Set<string>();
      for (const sentence of zh) {
        if (seenZh.has(sentence)) repeated.push(`${item.id} zh :: ${sentence}`);
        seenZh.add(sentence);
      }
      const seenEn = new Set<string>();
      for (const sentence of item.en.split(/(?<=[.!?])\s+/)) {
        if (sentence.length > 20 && seenEn.has(sentence)) repeated.push(`${item.id} en :: ${sentence}`);
        seenEn.add(sentence);
      }
    }
    assert.deepEqual(repeated, [], `sentence repeated in one reading: ${repeated.slice(0, 3).join(" | ")}`);
  });

  it("never runs two English sentences together without a full stop", () => {
    // A missing period is invisible in the Chinese and very visible to a
    // learner reading the English gloss: "...quiet rooms Last week I booked".
    const starters =
      "The|We|She|He|It|This|That|They|There|A|An|In|On|At|After|Before|When|If|But|So|Then|Last|Every";
    const runOn = new RegExp(`[a-z]{2,} (${starters})\\b`);
    const jammed: string[] = [];
    for (const item of libraryItems()) {
      for (const sentence of item.en.split(/(?<=[.!?])\s+/)) {
        const match = runOn.exec(sentence);
        // "called My Memories of Old Beijing" is a title, not a sentence.
        if (match && !/Old Beijing/.test(sentence.slice(Math.max(0, match.index), match.index + 40))) {
          jammed.push(`${item.id} :: ${sentence.slice(0, 90)}`);
        }
      }
      // A letter may close with a sign-off ("! ... Student Xiaoming") that
      // takes no full stop; anything longer must be punctuated.
      const trimmed = item.en.trim();
      const signOff = trimmed.split(/(?<=[.!?])\s+/).pop() ?? "";
      assert.ok(
        /[.!?)\u201d"]$/.test(trimmed) || signOff.split(/\s+/).length <= 3,
        `${item.id} does not end in a full stop`,
      );
    }
    assert.deepEqual(jammed, [], `run-on in English gloss: ${jammed.slice(0, 3).join(" | ")}`);
  });

  it("never queues an item below the threshold, at any band", () => {
    for (const band of READING_BANDS) {
      const { queue, study } = rankReading(band);
      for (const text of queue) {
        assert.ok(
          text.coverage.ratio >= USABLE_COVERAGE,
          `${text.id} is queued at band ${band} at ${(text.coverage.ratio * 100).toFixed(1)}%`,
        );
      }
      for (const text of study) {
        assert.ok(text.coverage.ratio < USABLE_COVERAGE);
      }
    }
  });
});

describe("reading completion evidence", () => {
  const completion = {
    itemId: "rd-b1-01",
    title: "商店时间",
    band: 1,
    coverage: 1,
    characters: 72,
  };

  it("writes one record into the existing evidence store", () => {
    const storage = new MemoryStorage();
    const records = recordReadingCompletion(completion, storage);
    assert.equal(records.length, 1);
    const record = records[0]!;
    assert.equal(record.milestoneId, "reading.input");
    assert.equal(record.status, "passed");
    assert.ok(record.measurement.includes("rd-b1-01"));
    assert.ok(record.measurement.includes("100.0%"));
    // The same key every other milestone writes: no new storage.
    const raw = storage.getItem(ATLAS_EVIDENCE_KEY);
    assert.ok(raw, "expected the shared evidence key to be written");
    assert.equal(JSON.parse(raw).length, 1);
  });

  it("is idempotent for the same sitting", () => {
    const storage = new MemoryStorage();
    recordReadingCompletion(completion, storage);
    const count = readEvidence(storage).length;
    recordReadingCompletion(completion, storage);
    assert.equal(readEvidence(storage).length, count);
  });

  it("appends a second, different item", () => {
    const storage = new MemoryStorage();
    recordReadingCompletion(completion, storage);
    recordReadingCompletion({ ...completion, itemId: "rd-b3-01", title: "停水通知", band: 3 }, storage);
    assert.equal(readEvidence(storage).length, 2);
    assert.ok(recordedReadingCompletion("rd-b3-01", storage));
    assert.equal(recordedReadingCompletion("rd-b4-01", storage), null);
  });
});

describe("the anonymous queue", () => {
  it("renders the ranked queue on /immerse without an account", () => {
    const page = source("app/(app)/immerse/page.tsx");
    assert.ok(page.includes("ReadingQueue"), "/immerse must mount the ranked queue");
    assert.ok(page.includes("readingTable"), "/immerse must read the measured table");
    assert.ok(!page.includes("/auth/login"), "/immerse must not send readers to sign in");
    assert.ok(!page.includes("redirect("), "/immerse must never redirect an anonymous reader");

    const queue = source("components/reading/ReadingQueue.tsx");
    assert.ok(queue.includes("USABLE_COVERAGE"), "the queue must filter at the measured threshold");
    assert.ok(queue.includes("classifyCoverage"), "the queue must label extensive at 98%");
    assert.ok(queue.includes("toFixed"), "the queue must show the measured figure, not a label");
    assert.ok(!queue.includes("useSession"), "the queue must not depend on a session");
  });
});

describe("reading audio", () => {
  /** The exact keys the generator produces and the coverage gate demands. */
  function required() {
    return libraryItems().map((item) => ({
      itemId: item.id,
      band: item.band as HskBand,
      keys: readingSentences(item.paragraphs.join("\n")).map((_, index) =>
        readingSentenceKey(item.id, index),
      ),
    }));
  }

  it("demands exactly one clip per sentence, one item at a time", () => {
    const items = required();
    assert.equal(items.length, libraryCount(), "the gate must see every library item");
    for (const item of items) {
      assert.ok(item.keys.length > 0, `${item.itemId} demands no audio at all`);
    }

    const total = items.reduce((sum, item) => sum + item.keys.length, 0);
    const report = auditReadingCoverage(items, {}, { checkFiles: false, exists: () => false });
    assert.equal(report.items, items.length);
    assert.equal(report.sentences, total, "the gate must demand one key per sentence");
    assert.ok(
      total >= 1_900,
      `expected 1,900+ sentence clips across ${items.length} items, got ${total}`,
    );
  });

  it("ships a manifest that covers every demanded sentence", () => {
    const manifest = loadReadingAudioManifest();
    const entries: Record<string, string> = {};
    for (const [key, entry] of Object.entries(manifest.entries)) entries[key] = entry.file;

    const report = auditReadingCoverage(required(), entries, {
      checkFiles: false,
      exists: () => true,
    });

    assert.equal(
      report.ok,
      true,
      `missing ${report.missingKeys.length} reading sentence clip(s): ` +
        report.missingKeys.slice(0, 5).join(", "),
    );
    assert.equal(report.covered, report.sentences);
  });
});
