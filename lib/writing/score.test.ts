import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  GRID,
  countInk,
  distanceField,
  distanceStats,
  emptyMask,
  inkBounds,
  inkCentroid,
  maskFromStrokes,
  shiftMask,
  type InkMask,
  type Point,
} from "@/lib/writing/mask";
import {
  CLOSE_DISTANCE,
  MATCH_DISTANCE,
  describeWriting,
  scoreFromDistance,
  scoreWriting,
} from "@/lib/writing/score";

function line(from: Point, to: Point): Point[] {
  return [from, to];
}

/** A four-sided outline: the simplest shape that is clearly not a line. */
function box(inset = 6, size = GRID): Point[][] {
  const low = inset;
  const high = size - inset;
  return [
    line({ x: low, y: low }, { x: high, y: low }),
    line({ x: high, y: low }, { x: high, y: high }),
    line({ x: high, y: high }, { x: low, y: high }),
    line({ x: low, y: high }, { x: low, y: low }),
  ];
}

function circle(radius: number): Point[] {
  const points: Point[] = [];
  for (let index = 0; index <= 120; index += 1) {
    const angle = (index / 120) * Math.PI * 2;
    points.push({ x: 16 + Math.cos(angle) * radius, y: 16 + Math.sin(angle) * radius });
  }
  return points;
}

function scribble(): Point[][] {
  const strokes: Point[][] = [];
  for (let y = 2; y < GRID - 2; y += 2) strokes.push(line({ x: 2, y }, { x: GRID - 3, y }));
  return strokes;
}

/**
 * A real attempt at 人, copied cell for cell from what the reference glyph and a
 * drawn attempt produced in the browser. This is the case that set the bands: it
 * is a recognisable 人 written a little narrow, and it must not be rejected.
 */
const REN_REFERENCE = `................................
................................
................................
................................
................................
...............##...............
...............##...............
...............##...............
...............##...............
...............##...............
..............###...............
..............###...............
..............####..............
..............####..............
..............####..............
.............######.............
.............######.............
............###..###............
...........####..####...........
...........###....###...........
..........####.....###..........
.........####......####.........
........####........####........
......#####..........#####......
.....#####............#####.....
.....####..............####.....
......#..................#......
................................
................................
................................
................................
................................`;

/** The writing below it: two strokes, sampled as a one-cell polyline. */
const REN_ATTEMPT = `................................
................................
................................
................................
................................
................................
................##..............
................##..............
...............###..............
...............##...............
...............##...............
...............##...............
..............##................
..............###...............
.............#####..............
.............#####..............
.............##.###.............
.............##..##.............
............##...###............
............##....##............
............##....###...........
...........###.....##...........
...........##......###..........
...........##.......##..........
..........###.......###.........
..........##.........##.........
................................
................................
................................
................................
................................
................................`;

function parseAscii(ascii: string): InkMask {
  const rows = ascii.split("\n").filter((row) => row.length > 0);
  const mask: InkMask = { size: GRID, data: new Uint8Array(GRID * GRID) };
  rows.forEach((row, y) => {
    [...row].forEach((cell, x) => {
      if (cell === "#") mask.data[y * GRID + x] = 1;
    });
  });
  return mask;
}

const target = maskFromStrokes(box());

describe("ink masks", () => {
  it("plots strokes and reports their bounds", () => {
    const mask = maskFromStrokes([line({ x: 4, y: 4 }, { x: 10, y: 4 })]);
    assert.ok(countInk(mask) >= 7);
    assert.deepEqual(inkBounds(mask), { minX: 4, minY: 4, maxX: 10, maxY: 4 });
  });

  it("has no bounds and no centroid for a blank sheet", () => {
    assert.equal(inkBounds(emptyMask()), null);
    assert.equal(inkCentroid(emptyMask()), null);
  });

  it("moves ink in the direction the shift says", () => {
    const mask = maskFromStrokes([line({ x: 4, y: 4 }, { x: 4, y: 8 })]);
    const moved = shiftMask(mask, 3, 0);
    assert.deepEqual(inkBounds(moved), { minX: 7, minY: 4, maxX: 7, maxY: 8 });
  });

  it("measures distance to the nearest ink, not to the origin", () => {
    const mask = maskFromStrokes([line({ x: 16, y: 10 }, { x: 16, y: 10 })]);
    const field = distanceField(mask);
    assert.equal(field[10 * GRID + 16], 0);
    assert.equal(field[10 * GRID + 18], 2);
    assert.equal(field[13 * GRID + 16], 3);
    assert.ok(field[0]! > 10);
  });

  it("reports a far percentile above the mean for a shape that is off", () => {
    const vertical = maskFromStrokes([line({ x: 16, y: 4 }, { x: 16, y: 28 })]);
    const diagonal = maskFromStrokes([line({ x: 4, y: 4 }, { x: 28, y: 28 })]);
    const stats = distanceStats(vertical, diagonal);
    assert.ok(stats.far > stats.mean);
  });
});

describe("writing score", () => {
  it("scores an exact copy as a match", () => {
    const result = scoreWriting(target, maskFromStrokes(box()));
    assert.equal(result.distance, 0);
    assert.equal(result.verdict, "match");
    assert.equal(result.score, 100);
    assert.deepEqual(result.reasons, []);
  });

  it("forgives a character written smaller or off-centre", () => {
    const smaller = scoreWriting(target, maskFromStrokes(box(8)));
    const shifted = scoreWriting(
      target,
      maskFromStrokes(box().map((stroke) => stroke.map((point) => ({ x: point.x + 3, y: point.y + 3 })))),
    );
    for (const result of [smaller, shifted]) {
      assert.equal(result.verdict, "match", `expected a match, distance ${result.distance.toFixed(2)}`);
    }
  });

  it("forgives a few stray marks on an otherwise correct character", () => {
    const result = scoreWriting(target, maskFromStrokes([...box(), line({ x: 2, y: 2 }, { x: 2, y: 12 })]));
    assert.equal(result.verdict, "match", `distance ${result.distance.toFixed(2)}`);
  });

  it("refuses a blank sheet", () => {
    const result = scoreWriting(target, emptyMask());
    assert.equal(result.score, 0);
    assert.equal(result.verdict, "off");
    assert.match(result.reasons[0]!, /Nothing was drawn/);
  });

  it("refuses a single dot, even though it is ink", () => {
    const result = scoreWriting(target, maskFromStrokes([line({ x: 16, y: 16 }, { x: 16, y: 16 })]));
    assert.equal(result.score, 0);
    assert.match(result.reasons[0]!, /mark rather than a character/);
  });

  it("fails one stroke of a box, which is what used to pass", () => {
    const result = scoreWriting(target, maskFromStrokes([line({ x: 6, y: 6 }, { x: 26, y: 6 })]));
    assert.equal(result.verdict, "off");
    assert.ok(result.distance > CLOSE_DISTANCE, `distance ${result.distance.toFixed(2)}`);
    assert.match(result.reasons.join(" "), /missing|wrong/);
  });

  it("fails three quarters of a box", () => {
    const result = scoreWriting(target, maskFromStrokes(box().slice(0, 3)));
    assert.equal(result.verdict, "off");
    assert.ok(result.distance > CLOSE_DISTANCE);
  });

  it("fails a circle written for a four-sided character", () => {
    const result = scoreWriting(target, maskFromStrokes([circle(10)]));
    assert.equal(result.verdict, "off", `distance ${result.distance.toFixed(2)}`);
  });

  it("accepts a real attempt at 人 written a little narrow", () => {
    const result = scoreWriting(parseAscii(REN_REFERENCE), parseAscii(REN_ATTEMPT));
    assert.equal(result.verdict, "match", `distance ${result.distance.toFixed(2)}`);
    assert.ok(result.score >= 80, `score ${result.score}`);
  });

  it("fails a scribble that covers the whole square", () => {
    const result = scoreWriting(target, maskFromStrokes(scribble()));
    assert.equal(result.verdict, "off", `distance ${result.distance.toFixed(2)}`);
    assert.match(result.reasons.join(" "), /does not belong/);
  });

  it("keeps the bands clear of both clusters", () => {
    const accepted = {
      exact: scoreWriting(target, maskFromStrokes(box())).distance,
      smaller: scoreWriting(target, maskFromStrokes(box(8))).distance,
      stray: scoreWriting(target, maskFromStrokes([...box(), line({ x: 2, y: 2 }, { x: 2, y: 12 })])).distance,
      narrowRen: scoreWriting(parseAscii(REN_REFERENCE), parseAscii(REN_ATTEMPT)).distance,
    };
    const rejected = {
      circle: scoreWriting(target, maskFromStrokes([circle(10)])).distance,
      scribble: scoreWriting(target, maskFromStrokes(scribble())).distance,
      threeEdges: scoreWriting(target, maskFromStrokes(box().slice(0, 3))).distance,
      oneEdge: scoreWriting(target, maskFromStrokes([line({ x: 6, y: 6 }, { x: 26, y: 6 })])).distance,
    };

    for (const [name, distance] of Object.entries(accepted)) {
      assert.ok(distance <= MATCH_DISTANCE, `${name} should be accepted, got ${distance.toFixed(2)}`);
    }
    for (const [name, distance] of Object.entries(rejected)) {
      assert.ok(distance > CLOSE_DISTANCE, `${name} should be rejected, got ${distance.toFixed(2)}`);
    }
    // The worst accepted case and the best rejected case must not be adjacent:
    // leave a margin of one tenth of a cell, or the bands are guesswork.
    const worstAccepted = Math.max(...Object.values(accepted));
    const bestRejected = Math.min(...Object.values(rejected));
    assert.ok(bestRejected - worstAccepted > 0.2, `margin ${(bestRejected - worstAccepted).toFixed(2)}`);
  });

  it("keeps the score consistent with the verdict", () => {
    assert.equal(scoreFromDistance(0), 100);
    assert.ok(scoreFromDistance(MATCH_DISTANCE) >= 79);
    assert.ok(scoreFromDistance(CLOSE_DISTANCE) >= 54);
    assert.equal(scoreFromDistance(Infinity), 0);
    assert.ok(scoreFromDistance(10) <= 20);
    for (let distance = 0; distance <= 3; distance += 0.05) {
      assert.ok(scoreFromDistance(distance) >= scoreFromDistance(distance + 0.05) - 0, "score must not rise with distance");
    }
  });

  it("describes each verdict without flattering the learner", () => {
    assert.match(describeWriting(scoreWriting(target, maskFromStrokes(box()))), /from memory/);
    assert.match(describeWriting(scoreWriting(target, emptyMask())), /Not scored/);
    assert.match(
      describeWriting(scoreWriting(target, maskFromStrokes([line({ x: 6, y: 6 }, { x: 26, y: 6 })]))),
      /Not yet/,
    );
  });
});
