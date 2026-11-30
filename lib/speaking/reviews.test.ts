import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { isStorableId } from "@/lib/drills/local-log";
import {
  SPEAKING_ATTEMPTS_KEY,
  mintSpeakingAttemptId,
  parseSpeakingAttempts,
  readSpeakingAttempts,
  recordSpeakingAttempt,
  type SpeakingAttemptRecord,
} from "./attempts";
import { mintTeacherReviewId } from "./ids";
import {
  TEACHER_REVIEWS_KEY,
  createTeacherReview,
  initialWordReviews,
  parseTeacherReviews,
  readTeacherReview,
  readTeacherReviews,
  saveTeacherReview,
  syllablesFor,
  type TeacherReview,
} from "./reviews";
import {
  REVIEW_SHEET_SCHEMA,
  formatReviewSheet,
  formatReviewSheetHtml,
  reviewSheetData,
  reviewSheetJson,
} from "./review-sheet";

class MemoryStorage implements Storage {
  private readonly map = new Map<string, string>();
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
    this.map.set(key, String(value));
  }
}

const AUDIO = `/audio/dialogue/${"a".repeat(40)}.mp3`;
const PROMPT_AUDIO = `/audio/dialogue/${"b".repeat(40)}.mp3`;

function sample(
  overrides: Partial<SpeakingAttemptRecord> = {},
  storage?: Storage | null,
): SpeakingAttemptRecord {
  const attempt = recordSpeakingAttempt(
    {
      band: 1,
      unitId: "hsk1-u001",
      exchangeId: "hsk1-u001.2",
      source: "loop",
      sceneTitle: "At the dorm",
      promptHanzi: "你是学生吗？",
      promptPinyin: "nǐ shì xuéshēng ma?",
      promptEn: "Are you a student?",
      promptAudio: PROMPT_AUDIO,
      targetHanzi: "我是学生",
      targetPinyin: "wǒ shì xuéshēng",
      targetEn: "I am a student.",
      targetAudio: AUDIO,
      transcript: "我是学",
      verdict: "partial",
      typed: false,
      failedCharacters: [{ char: "学", typed: "学", tone: 2 }, { char: "生", tone: 1 }],
      failedTones: [2, 1],
      ...overrides,
    },
    { at: new Date("2026-11-30T08:00:00.000Z"), storage },
  );
  assert.ok(attempt, "sample attempt should be storable");
  return attempt;
}

const reader = (char: string): string =>
  ({ 我: "wǒ", 是: "shì", 学: "xué", 生: "shēng" })[char] ?? "";

test("every minted attempt and review id satisfies the storable whitelist", () => {
  for (const seed of ["hsk1-u001", "学".repeat(48), "a".repeat(48)]) {
    for (const atMs of [0, 1_764_000_000_000, 8_640_000_000_000_000]) {
      const attemptId = mintSpeakingAttemptId(seed, atMs);
      assert.equal(isStorableId(attemptId), true, attemptId);
      assert.ok(attemptId.length <= 48);
      const reviewId = mintTeacherReviewId(attemptId, atMs);
      assert.equal(isStorableId(reviewId), true, reviewId);
      assert.ok(reviewId.length <= 48);
    }
  }
});

test("a speaking attempt round-trips through storage and corrupt values read empty", () => {
  const storage = new MemoryStorage();
  const attempt = sample({}, storage);
  assert.deepEqual(readSpeakingAttempts(storage), [attempt]);
  assert.equal(storage.getItem(SPEAKING_ATTEMPTS_KEY)?.includes(attempt.id), true);

  storage.setItem(SPEAKING_ATTEMPTS_KEY, "{broken");
  assert.deepEqual(readSpeakingAttempts(storage), []);
  assert.deepEqual(parseSpeakingAttempts("null"), []);

  storage.setItem(SPEAKING_ATTEMPTS_KEY, JSON.stringify(attempt));
  assert.deepEqual(readSpeakingAttempts(storage), [attempt]);
});

test("a teacher annotation attaches to its attempt and not a different exchange", () => {
  const storage = new MemoryStorage();
  const first = sample({ exchangeId: "hsk1-u001.2", unitId: "hsk1-u001" }, storage);
  const second = sample({ exchangeId: "hsk1-u002.4", unitId: "hsk1-u002" }, storage);

  const firstReview = createTeacherReview(
    first,
    {
      reviewer: "Li",
      note: "The 学 tone was flat.",
      words: [{ char: "学", pinyin: "xué", tone: 2, judgement: "unclear", note: "second tone" }],
    },
    new Date("2026-12-01T01:00:00.000Z"),
  );
  const secondReview = createTeacherReview(
    second,
    {
      reviewer: "Wang",
      note: "Good rhythm.",
      words: [{ char: "学", pinyin: "xué", tone: 2, judgement: "clear", note: "" }],
    },
    new Date("2026-12-01T02:00:00.000Z"),
  );

  saveTeacherReview(firstReview, storage);
  saveTeacherReview(secondReview, storage);

  assert.equal(readTeacherReview(first.id, storage)?.note, "The 学 tone was flat.");
  assert.equal(readTeacherReview(second.id, storage)?.note, "Good rhythm.");
  assert.notEqual(readTeacherReview(first.id, storage)?.exchangeId, second.exchangeId);

  const replaced = { ...firstReview, note: "Second pass: much better.", at: "2026-12-02T00:00:00.000Z" };
  saveTeacherReview(replaced, storage);
  assert.equal(readTeacherReview(first.id, storage)?.note, "Second pass: much better.");
  assert.equal(readTeacherReview(second.id, storage)?.note, "Good rhythm.");
  assert.equal(readTeacherReviews(storage).length, 2);
});

test("teacher reviews are tolerant of corrupt storage and wrong shapes", () => {
  const storage = new MemoryStorage();
  storage.setItem(TEACHER_REVIEWS_KEY, "not json");
  assert.deepEqual(readTeacherReviews(storage), []);
  assert.deepEqual(parseTeacherReviews('{"id":"bad"}'), []);
  assert.deepEqual(parseTeacherReviews("[]"), []);
});

test("the markdown sheet contains every required field, asserted one by one", () => {
  const attempt = sample();
  const review = createTeacherReview(
    attempt,
    {
      reviewer: "Li",
      note: "The final 生 was not audible.",
      words: [
        { char: "我", pinyin: "wǒ", tone: 3, judgement: "clear", note: "" },
        { char: "是", pinyin: "shì", tone: 4, judgement: "clear", note: "" },
        { char: "学", pinyin: "xué", tone: 2, judgement: "unclear", note: "flat" },
        { char: "生", pinyin: "shēng", tone: 1, judgement: "unclear", note: "missing" },
      ],
    },
    new Date("2026-12-01T01:00:00.000Z"),
  );
  const text = formatReviewSheet(attempt, review, reader);

  for (const line of [
    "# Speaking review sheet",
    `Attempt: ${attempt.id}`,
    `Exchange: ${attempt.exchangeId}`,
    "Unit: HSK 1 · hsk1-u001",
    `Scene: ${attempt.sceneTitle}`,
    `Recorded: ${attempt.at}`,
    "Source: speaking conversation",
    "Typed rehearsal: no",
    "Target: 我是学生",
    "Pinyin: wǒ shì xuéshēng",
    "English: I am a student.",
    `Target audio: ${AUDIO}`,
    "Learner's attempt (recogniser transcript): 我是学",
    "App verdict: partly understood",
    "## For the teacher",
    "| # | Character | Pinyin | Tone | Judgement | Note |",
    "| 1 | 我 | wǒ | 3 | clear | — |",
    "| 2 | 是 | shì | 4 | clear | — |",
    "| 3 | 学 | xué | 2 | unclear | flat |",
    "| 4 | 生 | shēng | 1 | unclear | missing |",
    "Overall note: The final 生 was not audible.",
    "Teacher: Li",
  ]) {
    assert.ok(text.includes(line), `missing line: ${line}`);
  }
  assert.equal(/@/.test(text), false);
  assert.equal(/supabase|service_role|bearer\s|eyJ[A-Za-z0-9_-]{10,}/i.test(text), false);
});

test("the HTML sheet embeds the audio, the target and a machine-readable block", () => {
  const attempt = sample();
  const review = createTeacherReview(
    attempt,
    { reviewer: "Li", note: "", words: [] },
    new Date("2026-12-01T01:00:00.000Z"),
  );
  const html = formatReviewSheetHtml(
    attempt,
    review,
    "https://dao.test/audio/dialogue/clip.mp3",
    reader,
  );

  assert.ok(html.includes('<audio controls preload="none"'));
  assert.ok(html.includes("https://dao.test/audio/dialogue/clip.mp3"));
  assert.ok(html.includes("我是学生"));
  assert.ok(html.includes("我是学"));
  assert.ok(html.includes(REVIEW_SHEET_SCHEMA));
  assert.ok(html.includes("Generated on the learner&#39;s device") || html.includes("Generated on the learner's device"));
  assert.equal(/supabase|service_role|bearer\s/i.test(html), false);

  const data = reviewSheetData(attempt, review);
  assert.equal(data.schema, REVIEW_SHEET_SCHEMA);
  assert.equal(data.attempt.id, attempt.id);
  assert.equal(data.review?.attemptId, attempt.id);
  assert.deepEqual(JSON.parse(reviewSheetJson(attempt, review)), data);
});

test("syllables map to characters and preserve a teacher's existing judgement", () => {
  const rows = syllablesFor("我是学生", "wǒ shì xuéshēng", reader);
  assert.deepEqual(rows, [
    { char: "我", pinyin: "wǒ", tone: 3 },
    { char: "是", pinyin: "shì", tone: 4 },
    { char: "学", pinyin: "xué", tone: 2 },
    { char: "生", pinyin: "shēng", tone: 1 },
  ]);

  const attempt = sample();
  const review = createTeacherReview(
    attempt,
    {
      reviewer: "Li",
      note: "",
      words: [{ char: "学", pinyin: "xué", tone: 2, judgement: "unclear", note: "too flat" }],
    },
    new Date("2026-12-01T01:00:00.000Z"),
  );
  const initial = initialWordReviews(rows, review);
  assert.equal(initial[2]?.judgement, "unclear");
  assert.equal(initial[2]?.note, "too flat");
  assert.equal(initial[0]?.judgement, "not-checked");
});

test("no file on the teacher handoff path performs a network upload", () => {
  const files = [
    new URL("./attempts.ts", import.meta.url),
    new URL("./reviews.ts", import.meta.url),
    new URL("./review-sheet.ts", import.meta.url),
    new URL("../../components/speaking/TeacherReviewBoard.tsx", import.meta.url),
  ];
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    assert.equal(/\bfetch\s*\(/.test(source), false, `${file.pathname} calls fetch`);
    assert.equal(/sendBeacon/.test(source), false, `${file.pathname} calls sendBeacon`);
    assert.equal(/XMLHttpRequest/.test(source), false, `${file.pathname} uses XHR`);
    assert.equal(/\.from\s*\(/.test(source), false, `${file.pathname} queries Supabase`);
  }
});
