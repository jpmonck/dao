import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { LoopScorecard, LoopLine } from "./score";
import {
  MAX_SESSIONS,
  SPEAKING_SESSIONS_KEY,
  appendSpeakingSession,
  readSpeakingSessions,
  recurringCharacters,
  sessionFromScorecard,
  type SpeakingSession,
} from "./session-log";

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

function line(overrides: Partial<LoopLine> & Pick<LoopLine, "exchangeId">): LoopLine {
  return {
    promptHanzi: "你好！",
    expectedHanzi: "我是学生。",
    expectedPinyin: "wǒ shì xué sheng。",
    expectedEn: "I am a student.",
    verdict: "understood",
    transcript: "我是学生",
    typed: false,
    failedCharacters: [],
    ...overrides,
  };
}

function card(lines: LoopLine[], at = "2026-12-01T09:00:00.000Z"): LoopScorecard {
  const understood = lines.filter((entry) => entry.verdict === "understood").length;
  return {
    at,
    exchanges: lines.length,
    understood,
    partial: lines.filter((entry) => entry.verdict === "partial").length,
    unclear: lines.filter((entry) => entry.verdict === "unclear").length,
    empty: lines.filter((entry) => entry.verdict === "empty").length,
    accuracy: lines.length > 0 ? understood / lines.length : 0,
    spoken: lines.some((entry) => !entry.typed),
    spokenCount: lines.filter((entry) => !entry.typed).length,
    typedCount: lines.filter((entry) => entry.typed).length,
    lines,
    failedTones: [],
    repair: null,
    headline: "",
    detail: "",
    toneNote: null,
  };
}

const MISSES = {
  notLand: [{ char: "我", typed: "你", tone: 3 }],
};

describe("speaking session log", () => {
  describe("sessionFromScorecard", () => {
    it("records the characters a spoken miss did not land", () => {
      const session = sessionFromScorecard(
        card([
          line({ exchangeId: "hsk1-u001.0" }),
          line({ exchangeId: "hsk1-u001.1", verdict: "partial", failedCharacters: MISSES.notLand }),
        ]),
        { band: 1, seed: 7 },
      );

      assert.equal(session.errorEvents.length, 1);
      assert.deepEqual(session.errorEvents[0], {
        kind: "character",
        hanzi: "我",
        tone: 3,
        unitId: "hsk1-u001",
      });
      assert.equal(session.band, 1);
      assert.equal(session.seed, 7);
      assert.equal(session.exchanges, 2);
      assert.equal(session.understood, 1);
    });

    it("does not examine an empty answer: that is the microphone, not the learner", () => {
      const session = sessionFromScorecard(
        card([
          line({
            exchangeId: "hsk1-u002.0",
            verdict: "empty",
            failedCharacters: MISSES.notLand,
          }),
        ]),
        { band: 1, seed: 1 },
      );
      assert.deepEqual(session.errorEvents, []);
    });

    it("keeps a typed answer out of the examiner's notes", () => {
      const session = sessionFromScorecard(
        card([
          line({
            exchangeId: "hsk1-u003.0",
            verdict: "partial",
            typed: true,
            failedCharacters: MISSES.notLand,
          }),
        ]),
        { band: 1, seed: 2 },
      );
      assert.deepEqual(session.errorEvents, []);
      assert.equal(session.typed, 1);
    });

    it("is idempotent on the loop's own timestamp", () => {
      const first = sessionFromScorecard(card([line({ exchangeId: "hsk1-u001.0" })]), {
        band: 1,
        seed: 1,
      });
      const second = sessionFromScorecard(card([line({ exchangeId: "hsk1-u001.0" })]), {
        band: 1,
        seed: 1,
      });
      assert.equal(first.id, second.id);

      const storage = new MemoryStorage();
      appendSpeakingSession(first, storage);
      appendSpeakingSession(second, storage);
      assert.equal(readSpeakingSessions(storage).length, 1);
    });
  });

  describe("the store", () => {
    it("round-trips through storage", () => {
      const storage = new MemoryStorage();
      const session = sessionFromScorecard(
        card([line({ exchangeId: "hsk1-u001.0", verdict: "unclear", failedCharacters: MISSES.notLand })]),
        { band: 1, seed: 3 },
      );
      const write = appendSpeakingSession(session, storage);
      assert.equal(write.saved, true);
      assert.ok(storage.getItem(SPEAKING_SESSIONS_KEY));
      assert.deepEqual(readSpeakingSessions(storage), [session]);
    });

    it("drops the oldest loops past the cap", () => {
      const storage = new MemoryStorage();
      for (let index = 0; index <= MAX_SESSIONS; index += 1) {
        const at = new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString();
        appendSpeakingSession(
          sessionFromScorecard(card([line({ exchangeId: "hsk1-u001.0" })], at), {
            band: 1,
            seed: index,
          }),
          storage,
        );
      }
      const sessions = readSpeakingSessions(storage);
      assert.equal(sessions.length, MAX_SESSIONS);
      // Newest last, oldest pruned.
      assert.equal(sessions[0]!.seed, 1);
      assert.equal(sessions[MAX_SESSIONS - 1]!.seed, MAX_SESSIONS);
    });

    it("reports an unwritable browser instead of throwing", () => {
      const session: SpeakingSession = {
        id: "x",
        at: "2026-12-01T09:00:00.000Z",
        band: 1,
        seed: 1,
        exchanges: 4,
        understood: 4,
        spoken: 4,
        typed: 0,
        errorEvents: [],
      };
      const write = appendSpeakingSession(session, undefined);
      assert.equal(write.saved, false);
      assert.equal(write.sessions.length, 1);
    });

    it("ignores a corrupt store rather than clearing it", () => {
      const storage = new MemoryStorage();
      storage.setItem(SPEAKING_SESSIONS_KEY, "{not json");
      assert.deepEqual(readSpeakingSessions(storage), []);
      assert.equal(storage.getItem(SPEAKING_SESSIONS_KEY), "{not json");

      storage.setItem(SPEAKING_SESSIONS_KEY, JSON.stringify([{ nonsense: true }]));
      assert.deepEqual(readSpeakingSessions(storage), []);
    });

    it("reads nothing when there is no browser", () => {
      assert.deepEqual(readSpeakingSessions(), []);
    });
  });

  describe("recurringCharacters", () => {
    function session(id: string, events: Array<[string, number | null]>): SpeakingSession {
      return {
        id,
        at: "2026-12-01T09:00:00.000Z",
        band: 1,
        seed: 1,
        exchanges: 4,
        understood: 0,
        spoken: 4,
        typed: 0,
        errorEvents: events.map(([hanzi, tone]) => ({
          kind: "character" as const,
          hanzi,
          tone,
          unitId: "hsk1-u001",
        })),
      };
    }

    it("needs the same character in two loops, not twice in one", () => {
      const oneLoop = [session("a", [["我", 3], ["我", 3]])];
      assert.deepEqual(recurringCharacters(oneLoop), []);

      const twoLoops = [session("a", [["我", 3]]), session("b", [["我", 3]])];
      assert.deepEqual(recurringCharacters(twoLoops), [
        { hanzi: "我", sessions: 2, tones: [3], unitId: "hsk1-u001" },
      ]);
    });

    it("puts the most frequent miss first, then groups by tone", () => {
      const sessions = [
        session("a", [["是", 4], ["我", 3]]),
        session("b", [["是", 4], ["我", 3]]),
        session("c", [["是", 4]]),
      ];
      assert.deepEqual(
        recurringCharacters(sessions).map((entry) => entry.hanzi),
        ["是", "我"],
      );
    });

    it("honours the limit", () => {
      const sessions = [
        session("a", [["我", 3], ["你", 3], ["他", 1]]),
        session("b", [["我", 3], ["你", 3], ["他", 1]]),
      ];
      const top = recurringCharacters(sessions, { limit: 2 });
      assert.equal(top.length, 2);
      // Same count and same tone: alphabetical, so the list is deterministic.
      assert.deepEqual(
        top.map((entry) => entry.hanzi),
        ["他", "你"],
      );
    });
  });
});
