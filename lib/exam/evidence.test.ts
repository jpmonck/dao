import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  ATLAS_EVIDENCE_KEY,
  EXAM_MOCK_MILESTONE,
  readEvidence,
  recordMockExamCompletion,
} from '@/lib/atlas/evidence';
import { MILESTONES } from '@/lib/atlas/milestones';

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

const base = {
  attemptId: 'hsk4-mock-a.abc',
  paperId: 'hsk4-mock-a',
  band: 4,
  points: 17,
  maxPoints: 28,
  share: 17 / 28,
  seconds: 1500,
};

describe('mock exam evidence', () => {
  it('names a milestone that exists in the atlas', () => {
    assert.ok(MILESTONES.some((milestone) => milestone.id === EXAM_MOCK_MILESTONE));
  });

  it('records a pass as passed and a fail as failed', () => {
    const storage = new MemoryStorage();
    recordMockExamCompletion({ ...base, passed: true }, storage);
    let records = readEvidence(storage);
    assert.equal(records.length, 1);
    assert.equal(records[0]!.milestoneId, 'exam.mock');
    assert.equal(records[0]!.status, 'passed');
    assert.equal(records[0]!.source, 'mock-exam');
    assert.match(records[0]!.measurement, /17 of 28/);

    const failing = new MemoryStorage();
    recordMockExamCompletion(
      { ...base, attemptId: 'hsk4-mock-b.def', paperId: 'hsk4-mock-b', points: 10, passed: false },
      failing,
    );
    assert.equal(readEvidence(failing)[0]!.status, 'failed');
  });

  it('does not append the same sitting twice, so a reload is not a second pass', () => {
    const storage = new MemoryStorage();
    recordMockExamCompletion({ ...base, passed: true }, storage);
    recordMockExamCompletion({ ...base, passed: true }, storage);
    assert.equal(readEvidence(storage).length, 1);
    assert.ok(storage.getItem(ATLAS_EVIDENCE_KEY)?.includes('hsk4-mock-a.abc'));
  });

  it('is additive: it does not disturb evidence already in the store', () => {
    const storage = new MemoryStorage();
    storage.setItem(
      ATLAS_EVIDENCE_KEY,
      JSON.stringify([
        {
          milestoneId: 'tone.isolated',
          status: 'passed',
          source: 'tone-drill',
          measurement: 'Existing record',
          at: new Date(Date.UTC(2026, 0, 1)).toISOString(),
        },
      ]),
    );
    recordMockExamCompletion({ ...base, passed: true }, storage);
    const records = readEvidence(storage);
    assert.equal(records.length, 2);
    assert.equal(records[0]!.milestoneId, 'tone.isolated');
    assert.equal(records[1]!.milestoneId, 'exam.mock');
  });
});
