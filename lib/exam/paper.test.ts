import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { getWords } from '@/lib/content/load';
import { gradeSubmission } from '@/lib/exam/grade';
import {
  buildPaper,
  PAPER_IDS,
  paperItemCount,
  paperSeconds,
  paperSummaries,
  parsePaperId,
  resetPaperCache,
  toClientPaper,
  type Paper,
} from '@/lib/exam/paper';
import { scorePaper, SECTION_REMEDY, type ScorablePaper } from '@/lib/exam/score';
import { MOCK_BANDS, PAPER_VARIANTS } from '@/lib/exam/types';
import { buildLexicon, segment } from '@/lib/reading/segment';
import { measureCoverage, vocabularyThroughBand } from '@/lib/reading/coverage';

/**
 * The fixed papers.
 *
 * The invariants are about the two ways a practice exam can lie:
 *
 * 1. It can change under the learner's feet, so a "score" compares two
 *    different tests. Determinism is tested by rebuilding from scratch.
 * 2. It can ask something the band never taught, or hide an answer in the
 *    browser. Both are tested against the same coverage machinery and the same
 *    client-payload boundary the app uses.
 */

const BANDS = MOCK_BANDS;

const STORABLE = /^[\p{L}\p{N}.:_-]+$/u;

function sourceItems(paper: Paper) {
  return paper.sections.flatMap((section) =>
    section.items.map((item) => ({ section: section.kind, item })),
  );
}

function chineseTexts(paper: Paper): string[] {
  const texts: string[] = [];
  for (const section of paper.sections) {
    for (const item of section.items) {
      if (item.kind === 'dictation') {
        texts.push(item.hanzi);
        continue;
      }
      texts.push(item.sourceText);
      if (item.text) texts.push(item.text);
      for (const option of item.options) {
        if (/[\u3400-\u9fff]/.test(option)) texts.push(option);
      }
    }
  }
  return texts;
}

function bandGate(band: number): (text: string) => boolean {
  const words = getWords();
  const known = vocabularyThroughBand(words, band);
  const lexicon = buildLexicon(words.filter((word) => word.band <= band));
  return (text: string): boolean => {
    if (!/[\u3400-\u9fff]/.test(text)) return true;
    return measureCoverage(segment(text, lexicon), known).unknown.length === 0;
  };
}

describe('fixed mock papers', () => {
  it('builds three papers at every band from 1 to 6', () => {
    assert.equal(PAPER_IDS.length, 18);
    assert.deepEqual(
      [...PAPER_IDS],
      BANDS.flatMap((band) => PAPER_VARIANTS.map((variant) => `hsk${band}-mock-${variant}`)),
    );
    for (const id of PAPER_IDS) {
      assert.ok(parsePaperId(id), `${id} does not parse`);
      const paper = buildPaper(id);
      assert.equal(paper.id, id);
      assert.ok(paperItemCount(paper) > 0);
      assert.ok(paperSeconds(paper) > 0);
    }
  });

  it('gives every paper listening and reading, and writing from HSK 3 up', () => {
    for (const band of BANDS) {
      for (const variant of PAPER_VARIANTS) {
        const paper = buildPaper(`hsk${band}-mock-${variant}`);
        const kinds = paper.sections.map((section) => section.kind);
        assert.ok(kinds.includes('listening'), `${paper.id} has no listening`);
        assert.ok(kinds.includes('reading'), `${paper.id} has no reading`);
        assert.equal(
          kinds.includes('writing'),
          band >= 3,
          `${paper.id} writing section does not match the band`,
        );
      }
    }
  });

  it('is deterministic across independent rebuilds', () => {
    for (const id of ['hsk1-mock-a', 'hsk3-mock-b', 'hsk6-mock-c']) {
      resetPaperCache();
      const first = toClientPaper(buildPaper(id));
      resetPaperCache();
      const second = toClientPaper(buildPaper(id));
      assert.deepEqual(second, first, `${id} changed between rebuilds`);

      const third = toClientPaper(buildPaper(id));
      assert.deepEqual(third, first, `${id} changed between two calls in one process`);
    }
  });

  it('does not repeat an item inside a paper, and shares no item across its three papers', () => {
    for (const band of BANDS) {
      const perPaper = PAPER_VARIANTS.map((variant) => {
        const paper = buildPaper(`hsk${band}-mock-${variant}`);
        const sources = sourceItems(paper);
        const keys = sources.map(({ item }) => item.sourceKey);
        assert.equal(new Set(keys).size, keys.length, `${paper.id} repeats a source item`);
        const ids = sources.map(({ item }) => item.id);
        assert.equal(new Set(ids).size, ids.length, `${paper.id} repeats an item id`);
        return new Set(keys);
      });

      const first = perPaper[0]!;
      const second = perPaper[1]!;
      const third = perPaper[2]!;
      const overlap = [...first].filter((key) => second.has(key) || third.has(key));
      const overlapOthers = [...second].filter((key) => third.has(key));
      assert.deepEqual(
        [...overlap, ...overlapOthers],
        [],
        `band ${band} papers share items`,
      );
    }
  });

  it('keeps every item answerable from the vocabulary taught up to its band', () => {
    for (const band of BANDS) {
      const gate = bandGate(band);
      for (const variant of PAPER_VARIANTS) {
        const paper = buildPaper(`hsk${band}-mock-${variant}`);
        for (const text of chineseTexts(paper)) {
          assert.ok(
            gate(text),
            `${paper.id} uses untaught material at band ${band}: ${text}`,
          );
        }
      }
    }
  });

  it('gives every reading item a cue to read, and cloze options are plain taught words', () => {
    for (const id of PAPER_IDS) {
      const paper = buildPaper(id);
      const reading = paper.sections.find((section) => section.kind === 'reading');
      assert.ok(reading);
      for (const item of reading.items) {
        assert.equal(item.kind, 'choice');
        assert.ok(item.text && item.text.trim().length > 0, `${id} ${item.id} has no text`);
        assert.ok(item.options.length >= 2, `${id} ${item.id} has too few options`);
        if (item.sourceKey.startsWith('cloze:')) {
          for (const option of item.options) {
            assert.match(option, /^[\u3400-\u9fff]+$/u, `${id} ${item.id} has a noisy option`);
          }
        }
      }
    }
  });

  it('uses storable ids, with dots rather than hashes', () => {
    for (const id of PAPER_IDS) {
      const paper = buildPaper(id);
      for (const { item } of sourceItems(paper)) {
        assert.match(item.id, STORABLE, `${item.id} is not storable`);
        assert.ok(!item.id.includes('#'), `${item.id} contains a hash`);
      }
    }
  });

  it('has a real recording for every listening and dictation item', () => {
    for (const id of PAPER_IDS) {
      const paper = buildPaper(id);
      for (const section of paper.sections) {
        for (const item of section.items) {
          if (section.kind === 'reading') continue;
          assert.ok(item.audio, `${id} ${item.id} has no audio`);
          const path = join(process.cwd(), 'public', item.audio.replace(/^\//, ''));
          assert.ok(existsSync(path), `${id} ${item.id} points at a missing clip: ${item.audio}`);
        }
      }
    }
  });

  it('never sends an answer key, transcription or gloss to the browser', () => {
    const forbidden = new Set([
      'answerIndex',
      'hanzi',
      'charPinyin',
      'sourceText',
      'sourceKey',
      'pinyin',
      'en',
    ]);

    function walk(value: unknown, path: string): void {
      if (Array.isArray(value)) {
        value.forEach((entry, index) => walk(entry, `${path}[${index}]`));
        return;
      }
      if (!value || typeof value !== 'object') return;
      for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
        assert.ok(!forbidden.has(key), `${path}.${key} would leak the answer key`);
        walk(child, `${path}.${key}`);
      }
    }

    for (const id of PAPER_IDS) {
      const client = toClientPaper(buildPaper(id));
      walk(client, id);
      const serialized = JSON.stringify(client);
      assert.ok(!serialized.includes('answerIndex'), `${id} serializes answerIndex`);
    }
  });

  it('marks a hand-computed key as a perfect pass, and a flipped key as a fail', () => {
    const paper = buildPaper('hsk4-mock-b');
    const responses: Record<string, string> = {};
    for (const { section, item } of sourceItems(paper)) {
      responses[item.id] =
        item.kind === 'dictation' ? item.hanzi : String(item.answerIndex);
      assert.ok(section.length > 0);
    }

    const perfect = gradeSubmission(paper, responses);
    assert.equal(perfect.points, perfect.maxPoints);
    assert.equal(perfect.share, 1);
    assert.equal(perfect.passed, true);
    assert.ok(perfect.items.every((item) => item.correct));

    const first = paper.sections[0]!.items[0]!;
    const flipped = {
      ...responses,
      [first.id]:
        first.kind === 'dictation'
          ? '错'
          : String((first.answerIndex + 1) % first.options.length),
    };
    const graded = gradeSubmission(paper, flipped);
    const outcome = graded.items.find((item) => item.id === first.id);
    assert.ok(outcome);
    assert.equal(outcome.correct, false);
    assert.equal(outcome.expected.length > 0, true);
    assert.ok(graded.points < graded.maxPoints);
  });

  it('marks an unanswered paper at zero', () => {
    const grade = gradeSubmission(buildPaper('hsk2-mock-c'), {});
    assert.equal(grade.points, 0);
    assert.equal(grade.passed, false);
    assert.ok(grade.items.every((item) => item.given === null && !item.correct));
  });

  it('states its scaling honestly and keeps the real 60% pass mark', () => {
    for (const id of PAPER_IDS) {
      const paper = buildPaper(id);
      assert.equal(paper.passShare, 0.6);
      assert.ok(paper.notes.some((note) => note.includes('not an official HSK paper')));
      assert.ok(
        paper.scaling.listening.ours < paper.scaling.listening.real,
        `${id} listening is not scaled`,
      );
      assert.ok(
        paper.scaling.reading.ours < paper.scaling.reading.real,
        `${id} reading is not scaled`,
      );
      if (paper.scaling.writing.real > 0) {
        assert.ok(paper.scaling.writing.ours < paper.scaling.writing.real);
      }
    }
  });

  it('summarises the same paper the page builds', () => {
    const summaries = paperSummaries();
    assert.equal(summaries.length, 18);
    for (const summary of summaries) {
      const paper = buildPaper(summary.id);
      assert.equal(summary.items, paperItemCount(paper));
      assert.equal(summary.seconds, paperSeconds(paper));
      assert.equal(summary.band, paper.band);
      assert.equal(summary.sections.length, paper.sections.length);
    }
  });
});

describe('exam scoring', () => {
  const paper: ScorablePaper = {
    sections: [
      {
        kind: 'listening',
        label: 'Listening',
        items: [{ id: 'l1' }, { id: 'l2' }, { id: 'l3' }, { id: 'l4' }],
      },
      {
        kind: 'reading',
        label: 'Reading',
        items: [{ id: 'r1' }, { id: 'r2' }, { id: 'r3' }, { id: 'r4' }],
      },
      { kind: 'writing', label: 'Writing', items: [{ id: 'w1' }] },
    ],
    pointsPerItem: 1,
    passShare: 0.6,
  };

  it('passes exactly at the pass mark and not a point below it', () => {
    const exact: ScorablePaper = {
      sections: [
        {
          kind: 'listening',
          label: 'Listening',
          items: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e' }],
        },
      ],
      pointsPerItem: 1,
      passShare: 0.6,
    };
    const threeOfFive = new Map([
      ['a', true],
      ['b', true],
      ['c', true],
      ['d', false],
      ['e', false],
    ]);
    const score = scorePaper(exact, threeOfFive);
    assert.equal(score.share, 0.6);
    assert.equal(score.passed, true, '3/5 is exactly 60% and must pass');

    const twoOfFive = new Map([
      ['a', true],
      ['b', true],
      ['c', false],
      ['d', false],
      ['e', false],
    ]);
    assert.equal(scorePaper(exact, twoOfFive).passed, false);
  });

  it('counts every item, including unanswered ones', () => {
    const score = scorePaper(paper, new Map([['l1', true], ['l2', true], ['l3', true]]));
    assert.equal(score.points, 3);
    assert.equal(score.maxPoints, 9);
    assert.equal(score.passed, false);
  });

  it('fails a paper with nothing answered and passes a perfect one', () => {
    assert.equal(scorePaper(paper, new Map()).points, 0);
    const all = new Map(
      paper.sections.flatMap((section) => section.items.map((item) => [item.id, true] as const)),
    );
    const score = scorePaper(paper, all);
    assert.equal(score.passed, true);
    assert.equal(score.share, 1);
  });

  it('keeps an absent section out of the strength and weakness call', () => {
    const withoutWriting: ScorablePaper = {
      ...paper,
      sections: paper.sections.filter((section) => section.kind !== 'writing'),
    };
    const results = new Map([
      ['l1', true],
      ['l2', true],
      ['l3', true],
      ['l4', true],
      ['r1', false],
      ['r2', false],
      ['r3', false],
      ['r4', false],
    ]);
    const score = scorePaper(withoutWriting, results);
    assert.equal(score.weakest?.kind, 'reading');
    assert.equal(score.strongest?.kind, 'listening');
    assert.equal(score.points, 4);
    assert.equal(score.maxPoints, 8);
  });

  it('names a section that scored zero rather than falling back to the first', () => {
    const results = new Map([
      ['l1', true],
      ['l2', true],
      ['l3', true],
      ['l4', true],
      ['r1', true],
      ['r2', true],
      ['r3', true],
      ['r4', true],
      ['w1', false],
    ]);
    assert.equal(scorePaper(paper, results).weakest?.kind, 'writing');
  });

  it('sends every section to a drill that exists', () => {
    for (const kind of ['listening', 'reading', 'writing'] as const) {
      const remedy = SECTION_REMEDY[kind];
      assert.ok(remedy.drill.startsWith('/'));
      assert.ok(remedy.label.length > 0);
      assert.ok(remedy.why.length > 0);
    }
  });
});
