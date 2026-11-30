import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  attemptById,
  attemptFromGrade,
  attemptsForBand,
  bandTrend,
  EXAM_ATTEMPTS_KEY,
  latestAttempt,
  parseAttempts,
  readAttempts,
  recordAttempt,
  type ExamAttempt,
} from '@/lib/exam/attempts';
import { gradeSubmission } from '@/lib/exam/grade';
import { buildPaper, toClientPaper } from '@/lib/exam/paper';
import { createSession } from '@/lib/exam/session';

/**
 * Attempt history, and the property that keeps readiness honest: one sitting is
 * one row. A reload of the result page must not add a second sample, because
 * two copies of a pass would move the posterior as if the learner had passed
 * twice.
 */

class MemoryStorage implements Storage {
  private data = new Map<string, string>();

  get length(): number {
    return this.data.size;
  }

  clear(): void {
    this.data.clear();
  }

  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.data.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.data.delete(key);
  }

  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

function fakeAttempt(id: string, band: number, passed: boolean, day: number): ExamAttempt {
  const at = new Date(Date.UTC(2026, 0, day, 9)).toISOString();
  return {
    id,
    paperId: `hsk${band}-mock-a`,
    band,
    label: `HSK ${band} · Mock A`,
    startedAt: at,
    finishedAt: at,
    score: {
      points: passed ? 12 : 4,
      maxPoints: 18,
      share: passed ? 12 / 18 : 4 / 18,
      passShare: 0.6,
      passed,
    },
    sections: [
      { kind: 'listening', label: 'Listening', correct: 5, total: 9, share: 5 / 9, secondsUsed: 300 },
      { kind: 'reading', label: 'Reading', correct: 5, total: 9, share: 5 / 9, secondsUsed: 500 },
    ],
    seconds: 800,
    items: [
      {
        id: `${id}.l.01`,
        kind: 'choice',
        section: 'listening',
        correct: passed,
        given: '0',
        expected: 'a',
      },
    ],
  };
}

describe('exam attempt history', () => {
  it('appends one row per attempt id, idempotently', () => {
    const storage = new MemoryStorage();
    const attempt = fakeAttempt('hsk4-mock-a.abc', 4, true, 1);
    recordAttempt(attempt, storage);
    recordAttempt(attempt, storage);
    const rows = readAttempts(storage);
    assert.equal(rows.length, 1);
    assert.equal(rows[0]!.id, attempt.id);
  });

  it('keeps two distinct sittings, sorted by finish time', () => {
    const storage = new MemoryStorage();
    recordAttempt(fakeAttempt('later', 4, true, 3), storage);
    recordAttempt(fakeAttempt('earlier', 4, false, 1), storage);
    const rows = attemptsForBand(readAttempts(storage), 4);
    assert.deepEqual(
      rows.map((row) => row.id),
      ['earlier', 'later'],
    );
    assert.equal(latestAttempt(readAttempts(storage), 4)?.id, 'later');
    assert.equal(attemptById(readAttempts(storage), 'earlier')?.score.passed, false);
  });

  it('limits the trend to the most recent attempts at that band', () => {
    const storage = new MemoryStorage();
    for (let day = 1; day <= 12; day += 1) {
      recordAttempt(fakeAttempt(`day-${day}`, 3, day % 2 === 0, day), storage);
    }
    recordAttempt(fakeAttempt('other-band', 4, true, 13), storage);
    const trend = bandTrend(readAttempts(storage), 3, 5);
    assert.equal(trend.length, 5);
    assert.deepEqual(
      trend.map((entry) => entry.attemptId),
      ['day-8', 'day-9', 'day-10', 'day-11', 'day-12'],
    );
    assert.equal(trend.at(-1)?.passed, true);
  });

  it('builds a complete row from the server grade and the sitting clock', () => {
    const storage = new MemoryStorage();
    const paper = buildPaper('hsk2-mock-c');
    const client = toClientPaper(paper);
    const session = createSession(client, Date.UTC(2026, 1, 1, 10));
    const responses: Record<string, string> = {};
    let index = 0;
    for (const section of paper.sections) {
      for (const item of section.items) {
        // Alternating right and wrong, so the row has both outcomes.
        responses[item.id] =
          index % 2 === 0
            ? item.kind === 'dictation'
              ? item.hanzi
              : String(item.answerIndex)
            : item.kind === 'dictation'
              ? '错'
              : String((item.answerIndex + 1) % item.options.length);
        index += 1;
      }
    }

    const grade = gradeSubmission(paper, responses);
    const attempt = attemptFromGrade({
      paper: client,
      session,
      grade,
      finishedAt: Date.UTC(2026, 1, 1, 10, 20),
    });
    assert.equal(attempt.id, session.attemptId);
    assert.equal(attempt.band, 2);
    assert.equal(attempt.score.maxPoints, grade.maxPoints);
    assert.equal(attempt.items.length, grade.items.length);
    assert.ok(attempt.items.every((item) => item.section === 'listening' || item.section === 'reading'));
    assert.equal(
      attempt.seconds,
      attempt.sections.reduce((sum, section) => sum + section.secondsUsed, 0),
    );
    assert.ok(attempt.items.some((item) => item.correct));
    assert.ok(attempt.items.some((item) => !item.correct));

    recordAttempt(attempt, storage);
    recordAttempt(attempt, storage);
    assert.equal(readAttempts(storage).length, 1, 'a reloaded result cannot double-count');
  });

  it('ignores a corrupt store instead of throwing the result away', () => {
    const storage = new MemoryStorage();
    storage.setItem(EXAM_ATTEMPTS_KEY, '{not json');
    assert.deepEqual(readAttempts(storage), []);
    assert.deepEqual(parseAttempts(null), []);
    assert.deepEqual(parseAttempts('[]'), []);
  });

  it('rejects a row that could not have come from a paper', () => {
    const bad = { ...fakeAttempt('bad', 4, true, 1), paperId: 'official-paper' };
    assert.deepEqual(parseAttempts(JSON.stringify([bad])), []);
  });
});
