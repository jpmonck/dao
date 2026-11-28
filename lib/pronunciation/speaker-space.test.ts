import assert from 'node:assert/strict';
import test from 'node:test';

import {
  anchorOctaves,
  chaoLevel,
  chaoTemplate,
  defaultSpeakerSpace,
  expectedPath,
  scoreInSpeakerSpace,
  speakerSpaceFromContours,
  toChao,
  trimEdges,
} from './speaker-space';

test('chaoLevel maps the speaker range onto 1-5 and clamps outside it', () => {
  const space = { lowSt: -4, highSt: 8, source: 'reference' as const };
  assert.equal(chaoLevel(-4, space), 1);
  assert.equal(chaoLevel(8, space), 5);
  assert.ok(Math.abs(chaoLevel(2, space) - 3) < 1e-9);

  // Below the floor and above the ceiling clamp rather than going out of range;
  // a learner who whispers a low pitch is still at level 1, not level -2.
  assert.equal(chaoLevel(-30, space), 1);
  assert.equal(chaoLevel(30, space), 5);
  assert.ok(Number.isNaN(chaoLevel(Number.NaN, space)));
});

test('speakerSpaceFromContours brackets the material and declares its source', () => {
  // A flat contour at 0, a rising one from -4 to +6: the space must cover both,
  // so the flat one sits mid-scale and the rising one spans most of it.
  const space = speakerSpaceFromContours([
    new Array(20).fill(0),
    Array.from({ length: 20 }, (_, i) => -4 + (10 * i) / 19),
  ]);
  assert.ok(space);
  assert.equal(space.source, 'reference');
  assert.ok(space.lowSt < -2 && space.lowSt > -6, `floor ${space.lowSt.toFixed(2)} should sit near the low end`);
  assert.ok(space.highSt > 3 && space.highSt < 8, `ceiling ${space.highSt.toFixed(2)} should sit near the high end`);

  const flat = chaoLevel(0, space);
  const top = chaoLevel(6, space);
  assert.ok(flat > 2 && flat < 4, `the flat contour should sit mid-scale, got ${flat.toFixed(2)}`);
  assert.ok(top > 4, `the rising contour's top should sit high, got ${top.toFixed(2)}`);

  // Too little data is refused rather than guessed at.
  assert.equal(speakerSpaceFromContours([[0, 1, 2]]), null);
  assert.equal(speakerSpaceFromContours([new Array(20).fill(0)]), null);
});

test('trimEdges removes creak at both ends and keeps a short contour intact', () => {
  const values = [99, 99, 0, 1, 2, 3, 99, 99];
  assert.deepEqual(trimEdges(values, 0.25), [0, 1, 2, 3]);
  assert.deepEqual(trimEdges([4, 5], 0.5), [4, 5]);
  assert.deepEqual(trimEdges([]), []);
});

test('anchorOctaves moves a whole clip by whole octaves only', () => {
  // A contour measured an octave low: every frame moves up 12, none by 7.
  const low = [-12.4, -12.1, -9.8, -13.1];
  const anchored = anchorOctaves(low);
  assert.ok(anchored.every((value) => value > -2 && value < 3), `got ${anchored.join(',')}`);

  // A contour already in range is untouched, including a real T3 excursion.
  const inRange = [0, -2, -4, -3, 1];
  assert.deepEqual(anchorOctaves(inRange), inRange);

  // Two octaves out is repaired by two.
  assert.deepEqual(anchorOctaves([24, 25, 26]), [0, 1, 2]);
  assert.deepEqual(anchorOctaves([]), []);
});

test('chaoTemplate keeps the canonical ordering of the four tones', () => {
  const first = (tone: 1 | 2 | 3 | 4) => chaoTemplate(tone)[0];
  const last = (tone: 1 | 2 | 3 | 4) => chaoTemplate(tone)[chaoTemplate(tone).length - 1];

  assert.ok(first(1) > first(2), 'T1 starts above T2');
  assert.ok(first(4) > first(1), 'T4 starts at the top');
  assert.ok(last(1) > last(2), 'T1 ends above T2');
  assert.ok(last(4) < last(3), 'T4 ends below T3');
  assert.equal(Math.min(...chaoTemplate(3)), chaoTemplate(3)[2], 'T3 dips in the middle');
});

test('expectedPath concatenates one segment per syllable without smoothing the join', () => {
  const single = expectedPath([1]);
  const pair = expectedPath([1, 4]);
  assert.equal(pair.length, single.length * 2);
  assert.deepEqual(pair.slice(0, single.length), single);

  // T4 ends at the floor and the next T1 starts at the ceiling. That jump is
  // real and must survive concatenation, otherwise 41 and 44 become the same
  // sequence with a different number of syllables.
  const join = expectedPath([4, 1]);
  const jump = join[single.length] - join[single.length - 1];
  assert.ok(jump > 2, `expected a level jump at the syllable boundary, got ${jump.toFixed(2)}`);
});

test('expectedPath only moves the last syllable when asked for a final target', () => {
  const citation = expectedPath([1, 2, 3]);
  const final = expectedPath([1, 2, 3], { finalPosition: 'final' });
  const segment = citation.length / 3;
  assert.deepEqual(final.slice(0, segment * 2), citation.slice(0, segment * 2));

  // The whole point of Gate B: a phrase-final T3 is a half-dip, so its target
  // ends lower than the citation target, which rises at the end.
  const citationTail = expectedPath([3]);
  const finalTail = expectedPath([3], { finalPosition: 'final' });
  assert.ok(finalTail[finalTail.length - 1] < citationTail[citationTail.length - 1] - 0.5);
  assert.ok(finalTail[finalTail.length - 1] < finalTail[0]);
});

test('scoreInSpeakerSpace prefers the tone that was produced', () => {
  const space = { lowSt: -4, highSt: 8, source: 'reference' as const };
  // A level trajectory close to T1.
  const t1 = toChao(new Array(20).fill(7), space);
  const best = [1, 2, 3, 4]
    .map((tone) => ({ tone, distance: scoreInSpeakerSpace(t1, [tone as 1 | 2 | 3 | 4]).distance }))
    .sort((a, b) => a.distance - b.distance)[0];
  assert.equal(best.tone, 1);

  // A fall from the top is T4, not T1.
  const falling = toChao(Array.from({ length: 20 }, (_, i) => 8 - (10 * i) / 19), space);
  const ranked = [1, 2, 3, 4]
    .map((tone) => ({ tone, distance: scoreInSpeakerSpace(falling, [tone as 1 | 2 | 3 | 4]).distance }))
    .sort((a, b) => a.distance - b.distance);
  assert.equal(ranked[0].tone, 4);
});

test('scoreInSpeakerSpace is honest about unusable input', () => {
  const empty = scoreInSpeakerSpace([], [1]);
  assert.equal(empty.verdict, 'wrong');
  assert.equal(empty.score, 0);
  assert.ok(!Number.isFinite(empty.distance));

  assert.equal(scoreInSpeakerSpace([3, 3, 3], []).verdict, 'wrong');
});

test('utterance centring removes the key but keeps the contrast between syllables', () => {
  const space = { lowSt: -4, highSt: 8, source: 'reference' as const };
  // Two syllables: high then low. Shifting the whole thing by three semitones
  // must not change the verdict when centring is on.
  const base = toChao([...new Array(20).fill(7), ...new Array(20).fill(0)], space);
  const shifted = toChao([...new Array(20).fill(4), ...new Array(20).fill(-3)], space);

  const a = scoreInSpeakerSpace(base, [1, 3], { centre: true }).distance;
  const b = scoreInSpeakerSpace(shifted, [1, 3], { centre: true }).distance;
  assert.ok(Math.abs(a - b) < 0.05, `centred distances should match across keys: ${a.toFixed(2)} vs ${b.toFixed(2)}`);

  // Without centring the shift is a real level difference and it costs.
  const c = scoreInSpeakerSpace(base, [1, 3]).distance;
  const d = scoreInSpeakerSpace(shifted, [1, 3]).distance;
  assert.ok(d > c, 'uncentred, the shifted contour should score worse');
});

test('defaultSpeakerSpace is a declared fallback with a usable span', () => {
  const space = defaultSpeakerSpace();
  assert.equal(space.source, 'default');
  assert.ok(space.highSt - space.lowSt >= 8, 'the fallback must not collapse the Chao scale');
  assert.ok(space.lowSt < 0 && space.highSt > 0, 'the fallback should straddle the speaker median');
});
