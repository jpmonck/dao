import assert from "node:assert/strict";
import test from "node:test";

import {
  RADICAL_STORIES_KEY,
  clearStory,
  parseStories,
  readStories,
  saveStory,
  storyFor,
} from "./local-stories";

/** A Storage stand-in: the module only uses get/setItem. */
function memoryStorage(initial?: Record<string, string>) {
  const data = new Map(Object.entries(initial ?? {}));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
    clear: () => data.clear(),
    key: () => null,
    get length() {
      return data.size;
    },
  } as unknown as Storage;
}

/** A storage that refuses writes, as private mode or a full quota does. */
function blockedStorage() {
  return {
    getItem: () => null,
    setItem: () => {
      throw new Error("QuotaExceededError");
    },
    removeItem: () => {},
    clear: () => {},
    key: () => null,
    length: 0,
  } as unknown as Storage;
}

test("a written story reads back for its own radical only", () => {
  const store = memoryStorage();
  assert.equal(saveStory("人", "A person walking on two legs", store), true);
  assert.equal(storyFor("人", store), "A person walking on two legs");
  assert.equal(storyFor("口", store), null);
});

test("saving twice replaces rather than appends", () => {
  const store = memoryStorage();
  saveStory("人", "first attempt", store);
  saveStory("人", "second attempt", store);
  assert.equal(storyFor("人", store), "second attempt");
  assert.equal(Object.keys(readStories(store)).length, 1);
});

test("surrounding whitespace is not stored", () => {
  const store = memoryStorage();
  saveStory("水", "  rivers flow  ", store);
  assert.equal(storyFor("水", store), "rivers flow");
});

test("an empty or whitespace-only story is refused, not stored as blank", () => {
  const store = memoryStorage();
  assert.equal(saveStory("火", "", store), false);
  assert.equal(saveStory("火", "    ", store), false);
  assert.equal(storyFor("火", store), null);
});

test("a failed write reports failure instead of claiming success", () => {
  const store = blockedStorage();
  assert.equal(saveStory("木", "a tree with roots", store), false);
});

test("corrupt storage reads as no stories rather than throwing", () => {
  assert.deepEqual(parseStories("{not json"), {});
  assert.deepEqual(parseStories("null"), {});
  assert.deepEqual(parseStories("[1,2,3]"), {});
  assert.deepEqual(parseStories('"a string"'), {});
});

test("entries that are not radical -> text are dropped", () => {
  const raw = JSON.stringify({
    人: "two legs",
    123: "numeric key",
    "一个很长的标识": "too long to be an id",
    empty: "   ",
    bad: 42,
  });
  assert.deepEqual(parseStories(raw), { 人: "two legs" });
});

test("over-long stories are capped, not rejected", () => {
  const store = memoryStorage();
  const long = "a".repeat(900);
  assert.equal(saveStory("口", long, store), true);
  assert.equal(storyFor("口", store)?.length, 500);
});

test("the table is capped so a runaway list cannot fill the quota", () => {
  const store = memoryStorage();
  for (let i = 0; i < 320; i += 1) {
    saveStory(`r${i % 10}`, `story ${i}`, store);
  }
  assert.ok(Object.keys(readStories(store)).length <= 300);
});

test("clearing removes one story and leaves the others", () => {
  const store = memoryStorage();
  saveStory("人", "two legs", store);
  saveStory("口", "an open mouth", store);
  clearStory("人", store);
  assert.equal(storyFor("人", store), null);
  assert.equal(storyFor("口", store), "an open mouth");
});

test("the key is namespaced with the rest of progress", () => {
  assert.ok(RADICAL_STORIES_KEY.startsWith("dao."));
  assert.ok(RADICAL_STORIES_KEY.includes("stories"));
  const store = memoryStorage();
  saveStory("日", "the sun", store);
  assert.ok(store.getItem(RADICAL_STORIES_KEY)?.includes("the sun"));
});

test("no storage (server render) reads empty and refuses writes", () => {
  assert.deepEqual(readStories(undefined), {});
  assert.equal(saveStory("月", "the moon", undefined), false);
});
