import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  answerItem,
  createSession,
  elapse,
  finishSection,
  markSubmitted,
  parseSession,
  remainingTotal,
  secondsUsed,
  sessionFor,
  withItemIndex,
} from '@/lib/exam/session';
import type { ClientPaper } from '@/lib/exam/types';

/**
 * The clock, including the part that is easy to fake: a reload.
 *
 * `elapse` takes the current time as an argument, so these tests can close a
 * tab for a minute without waiting a minute. The important assertion is that a
 * stored session loses the wall-clock time it was gone; a resume that restarts
 * the section would be a different, much easier exam.
 */

const paper: ClientPaper = {
  id: 'hsk3-mock-a',
  band: 3,
  label: 'HSK 3 · Mock A',
  sections: [
    {
      kind: 'listening',
      label: 'Listening',
      instructions: '',
      seconds: 30,
      items: [],
    },
    {
      kind: 'reading',
      label: 'Reading',
      instructions: '',
      seconds: 20,
      items: [],
    },
  ],
  pointsPerItem: 1,
  passShare: 0.6,
  scaling: {
    listening: { ours: 9, real: 30 },
    reading: { ours: 9, real: 30 },
    writing: { ours: 4, real: 10 },
  },
  notes: [],
};

describe('exam session clock', () => {
  it('starts every section full and says how much time is left overall', () => {
    const session = createSession(paper, 0);
    assert.deepEqual(session.remaining, [30, 20]);
    assert.deepEqual(session.locked, [false, false]);
    assert.equal(session.sectionIndex, 0);
    assert.equal(remainingTotal(session), 50);
    assert.equal(session.phase, 'running');
  });

  it('subtracts wall-clock time, not timer callbacks', () => {
    const session = createSession(paper, 0);
    const afterTen = elapse(session, 10_000);
    assert.deepEqual(afterTen.remaining, [20, 20]);
    assert.equal(afterTen.lastTickAt, 10_000);
    assert.equal(remainingTotal(afterTen), 40);

    const afterTwentyFive = elapse(afterTen, 35_000);
    assert.deepEqual(afterTwentyFive.remaining, [0, 15]);
    assert.deepEqual(afterTwentyFive.locked, [true, false]);
    assert.equal(afterTwentyFive.sectionIndex, 1);
    assert.equal(remainingTotal(afterTwentyFive), 15);
  });

  it('locks a finished section and forfeits its leftover time', () => {
    const session = elapse(createSession(paper, 0), 10_000);
    const finished = finishSection(session, 10_000);
    assert.deepEqual(finished.locked, [true, false]);
    assert.equal(finished.sectionIndex, 1);
    assert.deepEqual(finished.remaining, [20, 20]);
    assert.equal(remainingTotal(finished), 20, 'the 20 seconds left are lost');
  });

  it('does not lock the next section when the clock expired at the same moment', () => {
    // A `finishSection` click at the exact second the clock crosses must not
    // punish the learner twice by ending the section that just started.
    const beforeClick = createSession(paper, 0);
    const afterClick = finishSection(beforeClick, 30_000);
    assert.deepEqual(afterClick.locked, [true, false]);
    assert.equal(afterClick.sectionIndex, 1);
  });

  it('resumes from a parsed session after a reload and keeps burning the clock', () => {
    const beforeReload = elapse(createSession(paper, 0), 35_000);
    const stored = parseSession(JSON.stringify(beforeReload));
    assert.ok(stored);
    // The tab was closed for another 30 seconds; section two only had 15 left.
    const resumed = elapse(stored, 70_000);
    assert.deepEqual(resumed.remaining, [0, 0]);
    assert.deepEqual(resumed.locked, [true, true]);
    assert.equal(resumed.phase, 'finished');
    assert.equal(remainingTotal(resumed), 0);
  });

  it('finishes the paper when every section has locked', () => {
    const ended = elapse(createSession(paper, 0), 60_000);
    assert.equal(ended.phase, 'finished');
    assert.equal(elapse(ended, 90_000).phase, 'finished');
    assert.equal(markSubmitted(ended).phase, 'submitted');
  });

  it('keeps answers in the session and clamps oversized dictation', () => {
    const session = answerItem(createSession(paper, 0), 'hsk3-mock-a.r.01', '你好');
    assert.equal(session.answers['hsk3-mock-a.r.01'], '你好');
    const huge = answerItem(session, 'hsk3-mock-a.w.01', '字'.repeat(5000));
    assert.equal(huge.answers['hsk3-mock-a.w.01']?.length, 4000);
    assert.equal(answerItem(createSession(paper, 0), '', 'x').answers[''], undefined);
  });

  it('never moves the item cursor before the first item', () => {
    const session = withItemIndex(createSession(paper, 0), -3);
    assert.equal(session.itemIndex, 0);
    assert.equal(withItemIndex(session, 2.9).itemIndex, 2);
  });

  it('reports seconds used per section, including forfeited time', () => {
    const session = elapse(createSession(paper, 0), 35_000);
    const used = secondsUsed(paper, session);
    assert.equal(used.listening, 30);
    assert.equal(used.reading, 5);
    assert.equal(used.writing, 0);
  });

  it('only resumes a session for the same paper', () => {
    const session = createSession(paper, 0);
    assert.equal(sessionFor(session, 'hsk3-mock-a')?.paperId, 'hsk3-mock-a');
    assert.equal(sessionFor(session, 'hsk3-mock-b'), null);
  });

  it('rejects a malformed stored session instead of starting a fresh clock', () => {
    assert.equal(parseSession('{'), null);
    assert.equal(parseSession(JSON.stringify({ ...createSession(paper, 0), version: 99 })), null);
    assert.equal(
      parseSession(JSON.stringify({ ...createSession(paper, 0), remaining: [30] })),
      null,
    );
    assert.equal(
      parseSession(JSON.stringify({ ...createSession(paper, 0), sectionIndex: 5 })),
      null,
    );
  });
});
