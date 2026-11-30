import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { auditLessonCoverage, auditReadingCoverage, type CoverageLesson } from "./coverage";

const lesson = (unitId: string, band: CoverageLesson["band"], keys: string[]): CoverageLesson => ({
  unitId,
  band,
  keys,
});

describe("auditLessonCoverage", () => {
  it("fails when a required key was never generated, even with no manifest drift", () => {
    // The exact hole this gate exists for: an empty (or partial) manifest is
    // consistent with an empty disk, but the lesson still needs the clip.
    const report = auditLessonCoverage([lesson("hsk1-u001", 1, ["s:你好", "w00001"])], {}, {
      checkFiles: true,
      exists: () => false,
    });

    assert.equal(report.ok, false);
    assert.deepEqual(report.missingKeys.sort(), ["s:你好", "w00001"]);
    assert.deepEqual(report.incompleteUnits, ["hsk1-u001"]);
    assert.equal(report.complete, 0);
  });

  it("fails when the manifest names a file that is not on disk", () => {
    const report = auditLessonCoverage([lesson("hsk2-u001", 2, ["s:再见"])], {
      "s:再见": "/audio/zh/abc.mp3",
    }, {
      checkFiles: true,
      exists: () => false,
    });

    assert.equal(report.ok, false);
    assert.deepEqual(report.missingKeys, ["s:再见"]);
  });

  it("passes only when every required key has an entry and a file", () => {
    const report = auditLessonCoverage(
      [
        lesson("hsk1-u001", 1, ["s:你好", "w00001"]),
        lesson("hsk2-u001", 2, ["s:再见"]),
      ],
      {
        "s:你好": "/audio/zh/a.mp3",
        w00001: "/audio/zh/b.mp3",
        "s:再见": "/audio/zh/c.mp3",
      },
      { checkFiles: true, exists: () => true },
    );

    assert.equal(report.ok, true);
    assert.equal(report.lessons, 2);
    assert.equal(report.complete, 2);
    assert.equal(report.required, 3);
    assert.equal(report.covered, 3);
    assert.deepEqual(report.missingKeys, []);
    assert.deepEqual(report.incompleteUnits, []);
  });

  it("skips the file probe when clips live behind an object-storage base", () => {
    const report = auditLessonCoverage([lesson("hsk3-u001", 3, ["s:你好"])], {
      "s:你好": "/audio/zh/a.mp3",
    }, {
      checkFiles: false,
      exists: () => false,
    });

    assert.equal(report.ok, true);
    assert.equal(report.covered, 1);
  });

  it("reports per-band counts and names every incomplete unit", () => {
    const report = auditLessonCoverage(
      [
        lesson("hsk1-u001", 1, ["a", "b"]),
        lesson("hsk1-u002", 1, ["a"]),
        lesson("hsk2-u001", 2, ["c"]),
      ],
      { a: "/audio/zh/a.mp3", b: "/audio/zh/b.mp3" },
      { checkFiles: true, exists: () => true },
    );

    assert.equal(report.ok, false);
    const [band1, band2] = report.bands;
    assert.equal(band1.lessons, 2);
    assert.equal(band1.complete, 2);
    assert.equal(band1.required, 3);
    assert.equal(band1.covered, 3);
    assert.deepEqual(band1.incompleteUnits, []);
    assert.equal(band2.complete, 0);
    assert.deepEqual(band2.missingKeys, ["c"]);
    assert.deepEqual(band2.incompleteUnits, ["hsk2-u001"]);
    assert.deepEqual(report.incompleteUnits, ["hsk2-u001"]);
  });
});

describe("auditReadingCoverage", () => {
  const item = (itemId: string, band: 1 | 2 | 3 | 4, keys: string[]) => ({
    itemId,
    band,
    keys,
  });

  it("demands one clip per sentence key, not one per item", () => {
    const report = auditReadingCoverage(
      [item("rd-b1-01", 1, ["rd-b1-01#0", "rd-b1-01#1", "rd-b1-01#2"])],
      { "rd-b1-01#0": "/audio/reading/a.mp3" },
      { checkFiles: true, exists: () => true },
    );

    assert.equal(report.ok, false);
    assert.equal(report.items, 1);
    assert.equal(report.sentences, 3);
    assert.equal(report.covered, 1);
    assert.deepEqual(report.missingKeys.sort(), ["rd-b1-01#1", "rd-b1-01#2"]);
    assert.deepEqual(report.incompleteUnits, ["rd-b1-01"]);
  });

  it("passes when every sentence resolves to a file", () => {
    const report = auditReadingCoverage(
      [item("rd-b2-01", 2, ["rd-b2-01#0", "rd-b2-01#1"])],
      {
        "rd-b2-01#0": "/audio/reading/a.mp3",
        "rd-b2-01#1": "/audio/reading/b.mp3",
      },
      { checkFiles: true, exists: () => true },
    );

    assert.equal(report.ok, true);
    assert.equal(report.items, 1);
    assert.equal(report.sentences, 2);
    assert.equal(report.covered, 2);
    assert.equal(report.complete, 1);
  });

  it("fails when the manifest names a file that is not on disk", () => {
    const report = auditReadingCoverage(
      [item("rd-b3-01", 3, ["rd-b3-01#0"])],
      { "rd-b3-01#0": "/audio/reading/a.mp3" },
      { checkFiles: true, exists: () => false },
    );

    assert.equal(report.ok, false);
    assert.deepEqual(report.missingKeys, ["rd-b3-01#0"]);
  });
});
