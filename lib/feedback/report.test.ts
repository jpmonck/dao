import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { isStorableId } from "@/lib/drills/local-log";
import {
  FEEDBACK_STORAGE_KEY,
  captureFeedbackReport,
  deleteFeedbackReport,
  parseFeedbackReports,
  readFeedbackReports,
  saveFeedbackReport,
} from "./local";
import {
  MAX_FRAGMENT_LENGTH,
  decodeFeedbackFragment,
  encodeFeedbackFragment,
  feedbackLink,
  feedbackReportJson,
  formatFeedbackReport,
} from "./report";
import {
  FEEDBACK_LIMITS,
  buildId,
  mintFeedbackId,
  parseFeedbackReport,
  type FeedbackReport,
  type FeedbackSurface,
} from "./types";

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

const SURFACES: FeedbackSurface[] = [
  "unit",
  "lesson",
  "drill",
  "reading",
  "exam",
  "speaking",
];

function report(overrides: Partial<FeedbackReport> = {}): FeedbackReport {
  const base = captureFeedbackReport(
    {
      route: "/drills/grammar?band=1&set=2",
      surface: "drill",
      surfaceDetail: "grammar · cloze",
      unitId: "hsk1-u001",
      exerciseId: "grammar-hsk1-u001-003",
      readingItemId: null,
      paperId: null,
      exchangeId: null,
      lessonId: null,
      prompt: "我很饿，___ 去吃面。",
      answer: "所以",
      expected: "所以",
      note: "The pinyin under the blank says suǒyǐ but the answer key says suǒyi.",
    },
    {
      at: new Date("2026-11-30T06:30:00.000Z"),
      build: "abc1234",
      viewportWidth: 390,
      storage: null,
    },
  );
  return { ...base, ...overrides };
}

test("every minted report id satisfies the storable-id whitelist", () => {
  for (const surface of SURFACES) {
    for (const atMs of [0, 1, 1_764_000_000_000, 8_640_000_000_000_000]) {
      const id = mintFeedbackId(surface, atMs);
      assert.equal(isStorableId(id), true, `${surface} at ${atMs} minted ${id}`);
      assert.ok(id.length <= 48);
    }
  }
});

test("build id is a non-empty identifier, never an env var name", () => {
  const value = buildId();
  assert.equal(typeof value, "string");
  assert.ok(value.length > 0);
  assert.ok(value.length <= FEEDBACK_LIMITS.build);
  assert.notEqual(value, "NEXT_PUBLIC_BUILD_ID");
});

test("a surface with no answer captures an empty answer instead of throwing", () => {
  const captured = captureFeedbackReport(
    {
      route: "/drills/tone/first",
      surface: "drill",
      surfaceDetail: "First tones · day one",
      unitId: null,
      exerciseId: "first-tones",
      readingItemId: null,
      paperId: null,
      exchangeId: null,
      lessonId: null,
      prompt: "Hear the four tones.",
      answer: null as unknown as string,
      expected: "mā, má, mǎ, mà",
      note: "",
    },
    { at: new Date("2026-11-30T06:30:00.000Z"), build: "abc1234", storage: null },
  );

  assert.equal(captured.answer, "");
  assert.equal(parseFeedbackReport(captured)?.answer, "");
  assert.match(formatFeedbackReport(captured), /answer: —/);
});

test("a captured report round-trips through storage", () => {
  const storage = new MemoryStorage();
  const captured = captureFeedbackReport(
    {
      route: "/read/hsk1-r001",
      surface: "reading",
      surfaceDetail: "HSK 1 · reading",
      unitId: null,
      exerciseId: null,
      readingItemId: "hsk1-r001",
      paperId: null,
      exchangeId: null,
      lessonId: null,
      prompt: "我的家",
      answer: "",
      expected: "My home",
      note: "The third sentence has no audio.",
    },
    {
      at: new Date("2026-11-30T07:00:00.000Z"),
      build: "deadbee",
      viewportWidth: 1440,
      storage,
    },
  );

  assert.deepEqual(readFeedbackReports(storage), [captured]);
  assert.equal(storage.getItem(FEEDBACK_STORAGE_KEY)?.includes(captured.id), true);
  assert.deepEqual(parseFeedbackReport(JSON.parse(JSON.stringify(captured))), captured);
});

test("a corrupt stored value reads as an empty list and a single object is tolerated", () => {
  const storage = new MemoryStorage();
  storage.setItem(FEEDBACK_STORAGE_KEY, "{not json");
  assert.deepEqual(readFeedbackReports(storage), []);
  assert.deepEqual(parseFeedbackReports("null"), []);
  assert.deepEqual(parseFeedbackReports('"nope"'), []);

  const one = report();
  storage.setItem(FEEDBACK_STORAGE_KEY, JSON.stringify(one));
  assert.deepEqual(readFeedbackReports(storage), [one]);

  storage.setItem(
    FEEDBACK_STORAGE_KEY,
    JSON.stringify([one, one, { id: "bad", route: "/" }, 7]),
  );
  assert.deepEqual(readFeedbackReports(storage), [one]);
});

test("reports with an unstorable id or a missing route are dropped", () => {
  const valid = report();
  assert.equal(parseFeedbackReport({ ...valid, id: "not ok" }), null);
  assert.equal(parseFeedbackReport({ ...valid, route: "https://elsewhere.test" }), null);
  assert.equal(parseFeedbackReport({ ...valid, at: "not a date" }), null);
  assert.equal(parseFeedbackReport({ ...valid, surface: "email" }), null);
  assert.deepEqual(parseFeedbackReports(JSON.stringify([{ ...valid, id: "bad id" }])), []);
});

test("save inserts newest first, replaces by id, and deletes", () => {
  const storage = new MemoryStorage();
  const older = report({ id: "drill.1.aaaa", at: "2026-11-29T00:00:00.000Z" });
  const newer = report({ id: "drill.2.bbbb", at: "2026-11-30T00:00:00.000Z" });
  saveFeedbackReport(older, storage);
  saveFeedbackReport(newer, storage);
  assert.deepEqual(
    readFeedbackReports(storage).map((item) => item.id),
    ["drill.2.bbbb", "drill.1.aaaa"],
  );
  saveFeedbackReport({ ...older, note: "replaced" }, storage);
  assert.equal(readFeedbackReports(storage).find((item) => item.id === older.id)?.note, "replaced");
  assert.equal(readFeedbackReports(storage).length, 2);
  deleteFeedbackReport(older.id, storage);
  assert.deepEqual(
    readFeedbackReports(storage).map((item) => item.id),
    ["drill.2.bbbb"],
  );
});

test("the exported text contains every required field, asserted one by one", () => {
  const example = report();
  const text = formatFeedbackReport(example);

  assert.ok(text.includes(`id: ${example.id}`));
  assert.ok(text.includes(`when: ${example.at}`));
  assert.ok(text.includes(`route: ${example.route}`));
  assert.ok(text.includes("surface: drill (drill)"));
  assert.ok(text.includes(`surface detail: ${example.surfaceDetail}`));
  assert.ok(text.includes(`unit: ${example.unitId}`));
  assert.ok(text.includes("lesson: —"));
  assert.ok(text.includes(`exercise: ${example.exerciseId}`));
  assert.ok(text.includes("reading item: —"));
  assert.ok(text.includes("paper: —"));
  assert.ok(text.includes("exchange: —"));
  assert.ok(text.includes(`prompt: ${example.prompt}`));
  assert.ok(text.includes(`answer: ${example.answer}`));
  assert.ok(text.includes(`expected: ${example.expected}`));
  assert.ok(text.includes(`note: ${example.note}`));
  assert.ok(text.includes(`build: ${example.build}`));
  assert.ok(text.includes(`viewport: ${example.viewportWidth}px`));

  for (const label of [
    "unit:",
    "lesson:",
    "exercise:",
    "reading item:",
    "paper:",
    "exchange:",
  ]) {
    assert.ok(text.includes(label), `missing ${label}`);
  }
});

test("the exported text and JSON contain no credential-shaped value", () => {
  const example = report();
  for (const output of [formatFeedbackReport(example), feedbackReportJson(example)]) {
    assert.equal(/supabase/i.test(output), false);
    assert.equal(/service_role/i.test(output), false);
    assert.equal(/bearer\s/i.test(output), false);
    assert.equal(/eyJ[a-zA-Z0-9_-]{10,}/.test(output), false);
    assert.equal(/@/.test(output), false);
  }
});

test("the URL fragment round-trips and a worst-case report stays sane", () => {
  const example = report();
  assert.deepEqual(decodeFeedbackFragment(encodeFeedbackFragment(example)), example);
  assert.deepEqual(decodeFeedbackFragment(`#${encodeFeedbackFragment(example)}`), example);
  assert.equal(decodeFeedbackFragment("report=not-base64"), null);

  const worst = report({
    route: `/${"r".repeat(FEEDBACK_LIMITS.route - 1)}`,
    surfaceDetail: "学".repeat(FEEDBACK_LIMITS.surfaceDetail),
    prompt: "学".repeat(FEEDBACK_LIMITS.prompt),
    answer: "学".repeat(FEEDBACK_LIMITS.answer),
    expected: "学".repeat(FEEDBACK_LIMITS.expected),
    note: "学".repeat(FEEDBACK_LIMITS.note),
    build: "b".repeat(FEEDBACK_LIMITS.build),
    viewportWidth: 390,
  });
  // Caps make the stored values shorter than the limits; assert the encoded
  // artifact, which is what a chat client would actually carry.
  const parsed = parseFeedbackReport(worst);
  assert.ok(parsed);
  const fragment = encodeFeedbackFragment(parsed);
  assert.ok(fragment.length < MAX_FRAGMENT_LENGTH, `fragment was ${fragment.length}`);
  assert.deepEqual(decodeFeedbackFragment(fragment), parsed);

  const link = feedbackLink(parsed, "https://dao.test");
  assert.ok(link);
  assert.ok(link.startsWith("https://dao.test/"));
  assert.ok(link.includes("#report="));
});

test("no file on the capture path performs a network upload", () => {
  const files = [
    new URL("./local.ts", import.meta.url),
    new URL("./report.ts", import.meta.url),
    new URL("./export.ts", import.meta.url),
    new URL("./types.ts", import.meta.url),
    new URL("../../components/feedback/FeedbackFlag.tsx", import.meta.url),
  ];
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    assert.equal(/\bfetch\s*\(/.test(source), false, `${file.pathname} calls fetch`);
    assert.equal(/sendBeacon/.test(source), false, `${file.pathname} calls sendBeacon`);
    assert.equal(/XMLHttpRequest/.test(source), false, `${file.pathname} uses XHR`);
    assert.equal(/\.from\s*\(/.test(source), false, `${file.pathname} queries Supabase`);
  }
});
