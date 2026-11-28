import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { checkSpeaking, type SpeakingPrompt } from '@/lib/drills/speaking';
import { generateSpeaking, speakingCoverage } from '@/lib/drills/speaking-prompts';

/**
 * Speaking is the one skill this app cannot measure properly, so the tests are
 * mostly about the boundary: the verdict must never claim more than a
 * transcript comparison can support.
 */

const PROMPT: SpeakingPrompt = {
  id: 'say-1',
  band: 1,
  unitId: 'hsk1-u001',
  hanzi: '我是学生',
  pinyin: 'wǒ shì xué shēng',
  en: 'I am a student.',
  length: 4,
};

describe('speaking check', () => {
  it('calls a clean transcription understood', () => {
    const check = checkSpeaking(PROMPT, '我是学生');
    assert.equal(check.verdict, 'understood');
    assert.equal(check.intelligibility, 1);
  });

  it('tolerates one dropped character in a longer line, the way a listener would', () => {
    const longer: SpeakingPrompt = {
      ...PROMPT,
      hanzi: '我今天去学校学习汉语',
      length: 9,
    };
    const check = checkSpeaking(longer, '我今天去学校学汉语');
    assert.equal(check.verdict, 'understood');
    assert.equal(check.alignment.mistakes.length, 1);
  });

  it('does not call a quarter of a short line missing "understood"', () => {
    // Four characters with one missing is 75%: a listener would notice.
    const check = checkSpeaking(PROMPT, '我学生');
    assert.equal(check.verdict, 'close');
    assert.equal(check.alignment.correct, 3);
  });

  it('separates partly understood from not understood', () => {
    const half = checkSpeaking(PROMPT, '我是');
    assert.equal(half.verdict, 'close');
    const nothing = checkSpeaking(PROMPT, '今天天气');
    assert.equal(nothing.verdict, 'unclear');
  });

  it('reports silence as silence, not as being misunderstood', () => {
    const check = checkSpeaking(PROMPT, '   ');
    assert.equal(check.verdict, 'silent');
    assert.equal(check.transcript, '');
  });

  it('keeps the transcript so the learner can see what it heard', () => {
    const check = checkSpeaking(PROMPT, '我是雪生');
    assert.equal(check.transcript, '我是雪生');
    assert.equal(check.alignment.mistakes.length, 1);
    assert.equal(check.verdict, 'close');
  });

  it('never reports more than 100% intelligibility', () => {
    const check = checkSpeaking(PROMPT, '我是学生我是学生');
    assert.ok(check.intelligibility <= 1);
  });
});

describe('speaking prompts', () => {
  it('draws from the authored corpus and stays within a breath', () => {
    const prompts = generateSpeaking({ band: 1, count: 6, seed: 3 });
    assert.ok(prompts.length > 0);
    for (const prompt of prompts) {
      assert.ok(prompt.length >= 3 && prompt.length <= 16, `${prompt.hanzi} is ${prompt.length}`);
      assert.ok(prompt.hanzi.length > 0 && prompt.en.length > 0);
    }
  });

  it('walks from short to long inside a set', () => {
    const prompts = generateSpeaking({ band: 2, count: 8, seed: 1 });
    for (let index = 1; index < prompts.length; index += 1) {
      assert.ok(
        prompts[index]!.length >= prompts[index - 1]!.length,
        `prompt ${index} is shorter than the one before it`,
      );
    }
  });

  it('rotates which lines appear for a different seed', () => {
    const first = generateSpeaking({ band: 3, count: 5, seed: 1 }).map((p) => p.hanzi);
    const second = generateSpeaking({ band: 3, count: 5, seed: 40 }).map((p) => p.hanzi);
    assert.notDeepEqual(first, second);
  });

  it('reports honest coverage per band', () => {
    const coverage = speakingCoverage(1);
    assert.ok(coverage.lines > 0);
    assert.ok(coverage.shortest >= 3);
    assert.ok(coverage.longest <= 16);
  });
});
