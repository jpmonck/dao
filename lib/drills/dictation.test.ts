import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { generateDictation } from '@/lib/drills/dictation';
import {
  gradeDictation,
  listensNote,
  normaliseDraft,
} from '@/lib/drills/dictation-grade';

/**
 * Dictation grading.
 *
 * The alignment cases are the ones that matter: a learner who drops one
 * character must not be told everything after it is wrong, because that turns a
 * single mistake into a demoralising row of red.
 */

const PINYIN: Record<string, string> = {
  他: 'tā',
  她: 'tā',
  它: 'tā',
  是: 'shì',
  我: 'wǒ',
  在: 'zài',
  再: 'zài',
  家: 'jiā',
  好: 'hǎo',
  的: 'de',
  得: 'de',
};

describe('dictation audio', () => {
  it('uses the recorded dialogue clip for every line, not a browser voice', () => {
    const items = generateDictation({ band: 1, count: 6, seed: 1 });
    assert.ok(items.length > 0, 'HSK 1 should offer dictation lines');
    for (const item of items) {
      assert.ok(item.audio, `${item.hanzi} has no recorded clip`);
      assert.match(item.audio!, /^\/audio\/dialogue\/[a-f0-9]{40}\.mp3$/);
    }
  });
});

describe('dictation grading', () => {
  it('strips punctuation and whitespace before comparing', () => {
    assert.equal(normaliseDraft('你好，世界！'), '你好世界');
    assert.equal(normaliseDraft(' 你好, 世界. '), '你好世界');
  });

  it('scores a perfect line as exact', () => {
    const result = gradeDictation({ hanzi: '你好！' }, '你好');
    assert.equal(result.exact, true);
    assert.equal(result.score, 1);
    assert.equal(result.correct, 2);
    assert.equal(result.total, 2);
  });

  it('does not punish a missing character by marking everything after it wrong', () => {
    // Target 我是学生, typed 我学生: 是 is missing, the rest is right.
    const result = gradeDictation({ hanzi: '我是学生' }, '我学生');
    assert.equal(result.total, 4);
    assert.equal(result.correct, 3);
    assert.deepEqual(
      result.mistakes.map((cell) => cell.status),
      ['missing'],
    );
    assert.equal(result.mistakes[0]!.target, '是');
  });

  it('counts an inserted character as extra, not as a wrong answer', () => {
    const result = gradeDictation({ hanzi: '我是学生' }, '我是个学生');
    assert.equal(result.correct, 4);
    assert.equal(result.mistakes.length, 1);
    assert.equal(result.mistakes[0]!.status, 'extra');
    assert.equal(result.mistakes[0]!.typed, '个');
    assert.equal(result.exact, false);
  });

  it('calls a same-sound substitution a homophone', () => {
    // 他 for 她: the learner heard tā correctly and chose the wrong character.
    const result = gradeDictation(
      { hanzi: '她是我朋友', charPinyin: PINYIN },
      '他是我朋友',
    );
    assert.equal(result.homophones.length, 1);
    assert.equal(result.homophones[0]!.target, '她');
    assert.equal(result.homophones[0]!.typed, '他');
    assert.equal(result.exact, false);
  });

  it('does not call a different-sound substitution a homophone', () => {
    const result = gradeDictation({ hanzi: '我很好', charPinyin: PINYIN }, '我很家');
    assert.equal(result.homophones.length, 0);
    assert.equal(result.mistakes[0]!.status, 'wrong');
  });

  it('does not claim a homophone it cannot verify', () => {
    // Without a pinyin table there is no evidence, so no claim is made.
    const result = gradeDictation({ hanzi: '她好' }, '他好');
    assert.equal(result.homophones.length, 0);
    assert.equal(result.mistakes[0]!.status, 'wrong');
  });

  it('scores an empty draft as zero rather than throwing', () => {
    const result = gradeDictation({ hanzi: '你好' }, '');
    assert.equal(result.score, 0);
    assert.equal(result.correct, 0);
    assert.equal(result.total, 2);
    assert.equal(result.exact, false);
  });

  it('scores punctuation-only input as nothing typed', () => {
    const result = gradeDictation({ hanzi: '你好' }, '，。！');
    assert.equal(result.correct, 0);
    assert.equal(result.total, 2);
  });

  it('handles a completely different line without exploding', () => {
    const result = gradeDictation({ hanzi: '我是中国人', charPinyin: PINYIN }, '你好');
    assert.equal(result.correct, 0);
    assert.equal(result.total, 5);
    assert.ok(result.mistakes.length > 0);
  });

  it('keeps cells in reading order', () => {
    const result = gradeDictation({ hanzi: '我在家' }, '我再家');
    const order = result.cells.map((cell) => cell.typed ?? cell.target);
    assert.deepEqual(order, ['我', '再', '家']);
  });

  it('annotates replays instead of hiding them', () => {
    assert.equal(listensNote(1), null);
    assert.match(listensNote(2) ?? '', /still dictation/);
    assert.match(listensNote(6) ?? '', /transcribing/);
  });
});
