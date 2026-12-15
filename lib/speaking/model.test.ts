import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { LoopCheck } from "./evaluate";
import {
  buildModelMessages,
  generateModelReply,
  parseModelReply,
  validateModelReply,
} from "./model";
import type { SpeakingExchange } from "./types";

const EXCHANGE: SpeakingExchange = {
  id: "hsk1-u001#0",
  unitId: "hsk1-u001",
  sceneTitle: "Two new students",
  sceneSetting: "Before class.",
  promptHanzi: "你是学生吗？",
  promptPinyin: "nǐ shì xué sheng ma？",
  promptEn: "Are you a student?",
  promptAudio: null,
  expectedHanzi: "是，我是学生。",
  expectedPinyin: "shì，wǒ shì xué sheng。",
  expectedEn: "Yes, I'm a student.",
  expectedAudio: null,
  accepts: [],
  yesNo: true,
  acceptPrefix: null,
  followUpHanzi: null,
  followUpPinyin: null,
  followUpEn: null,
  followUpAudio: null,
  position: 1,
};

const CHECK: LoopCheck = {
  verdict: "understood",
  transcript: "是我是学生",
  target: "是我是学生",
  alignment: {
    score: 1,
    correct: 5,
    total: 5,
    cells: [],
    mistakes: [],
    homophones: [],
    exact: false,
  },
  diagnostic: {
    score: 1,
    correct: 5,
    total: 5,
    cells: [],
    mistakes: [],
    homophones: [],
    exact: false,
  },
  intelligibility: 1,
  matchedBy: "accept",
  failedCharacters: [],
  failedTones: [],
};

const MET = new Set(["你", "好", "是", "我", "学", "生", "吗"]);

function fakeFetch(payload: unknown, status = 200): typeof fetch {
  return (async () =>
    new Response(JSON.stringify(payload), {
      status,
      headers: { "content-type": "application/json" },
    })) as typeof fetch;
}

describe("model vocabulary guard", () => {
  it("accepts a short reply made only of met characters", () => {
    assert.deepEqual(validateModelReply("你好！", MET), { ok: true, reply: "你好！" });
  });

  it("rejects Latin, empty and over-long replies", () => {
    assert.equal(validateModelReply("hello", MET).ok, false);
    assert.equal(validateModelReply("，。！", MET).ok, false);
    const long = "你".repeat(31);
    const result = validateModelReply(long, MET);
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.reason, "too-long");
  });

  it("rejects a character the learner has not met", () => {
    const result = validateModelReply("龘", MET);
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.reason, "unmet-vocabulary");
  });

  it("tells the model exactly which characters are allowed", () => {
    const messages = buildModelMessages({
      band: 1,
      exchange: EXCHANGE,
      check: CHECK,
      transcript: CHECK.transcript,
      metCharacters: MET,
    });
    assert.match(messages.system, /Allowed characters/);
    for (const character of MET) assert.ok(messages.system.includes(character));
    assert.match(messages.user, /The learner said: 是我是学生/);
  });
});

describe("model reply parsing", () => {
  it("reads JSON, a fenced block, and a plain sentence", () => {
    assert.equal(parseModelReply('{"reply":"你好"}'), "你好");
    assert.equal(parseModelReply('```json\n{"reply":"你好"}\n```'), "你好");
    assert.equal(parseModelReply("你好！"), "你好！");
  });

  it("refuses a non-sentence wrapper", () => {
    assert.equal(parseModelReply('{"text":"你好"}'), null);
    assert.equal(parseModelReply("   "), null);
  });
});

describe("model fallback", () => {
  it("does not call a model without a key, and says so", async () => {
    let calls = 0;
    const result = await generateModelReply({
      band: 1,
      exchange: EXCHANGE,
      check: CHECK,
      transcript: CHECK.transcript,
      metCharacters: MET,
      apiKey: "",
      fetchImpl: (async () => {
        calls += 1;
        return new Response("{}");
      }) as typeof fetch,
    });
    assert.equal(calls, 0);
    assert.equal(result.configured, false);
    assert.equal(result.reply, null);
    assert.match(result.note!, /No AI tutor is connected/);
    assert.match(result.note!, /written scenes/);
  });

  it("returns a checked model line", async () => {
    const result = await generateModelReply({
      band: 1,
      exchange: EXCHANGE,
      check: CHECK,
      transcript: CHECK.transcript,
      metCharacters: MET,
      apiKey: "test-key",
      fetchImpl: fakeFetch({ choices: [{ message: { content: '{"reply":"你好"}' } }] }),
    });
    assert.equal(result.configured, true);
    assert.equal(result.reply, "你好");
    assert.equal(result.reason, "ok");
    assert.ok(result.pinyin && result.pinyin.length > 0);
  });

  it("discards a model line that uses unmet vocabulary", async () => {
    const result = await generateModelReply({
      band: 1,
      exchange: EXCHANGE,
      check: CHECK,
      transcript: CHECK.transcript,
      metCharacters: MET,
      apiKey: "test-key",
      fetchImpl: fakeFetch({ choices: [{ message: { content: '{"reply":"龘"}' } }] }),
    });
    assert.equal(result.reply, null);
    assert.match(result.note!, /not met/);
    assert.equal(result.reason, "invalid");
  });

  it("treats a 401 as a normal fallback, not an exception", async () => {
    const result = await generateModelReply({
      band: 1,
      exchange: EXCHANGE,
      check: CHECK,
      transcript: CHECK.transcript,
      metCharacters: MET,
      apiKey: "bad-key",
      fetchImpl: fakeFetch({ error: "unauthorized" }, 401),
    });
    assert.equal(result.reply, null);
    assert.match(result.note!, /401/);
    assert.equal(result.reason, "request-failed");
  });

  it("falls back when the network throws", async () => {
    const result = await generateModelReply({
      band: 1,
      exchange: EXCHANGE,
      check: CHECK,
      transcript: CHECK.transcript,
      metCharacters: MET,
      apiKey: "test-key",
      fetchImpl: (async () => {
        throw new Error("offline");
      }) as typeof fetch,
    });
    assert.equal(result.reply, null);
    assert.match(result.note!, /did not answer in time/);
  });
});
