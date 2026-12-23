import assert from "node:assert/strict";
import { describe, it } from "node:test";

import graphFile from "../../content/generated/character-graph.json";
import indexFile from "../../content/generated/character-index.json";
import charactersFile from "../../content/generated/characters.json";

/**
 * These tests guard the two generated artifacts, not the generator. If a build
 * starts emitting decomposed garbage, IDS operators or a mis-sorted frequency
 * list, the site would look fine while teaching nonsense, so the invariants are
 * asserted on the shipped JSON.
 */

interface Row {
  hanzi: string;
  pinyin: string | null;
  strokes: number | null;
  radical: string | null;
  frequencyRank: number | null;
  wordCount: number;
  band: number | null;
  components: string[];
  phonetic: string | null;
  cue: string | null;
  gloss: string;
}

const index = indexFile as unknown as {
  fields: string[];
  counts: { characters: number; ranked: number; withStrokes: number };
  rows: unknown[][];
};

const graph = graphFile as unknown as {
  counts: { characters: number; withPhonetic: number; families: number };
  entries: Record<
    string,
    {
      ids: string;
      components: Array<{ char: string; pinyin: string | null; gloss: string | null; role: string }>;
      phonetic: { char: string; cue: string } | null;
      family: string[];
      gloss: string[];
    }
  >;
};

const spine = charactersFile as unknown as Array<{ hanzi: string; band: number }>;

const rows: Row[] = index.rows.map((raw) => ({
  hanzi: String(raw[0]),
  pinyin: raw[1] === null ? null : String(raw[1]),
  strokes: typeof raw[2] === "number" ? raw[2] : null,
  radical: raw[3] === null ? null : String(raw[3]),
  frequencyRank: typeof raw[4] === "number" ? raw[4] : null,
  wordCount: typeof raw[5] === "number" ? raw[5] : 0,
  band: typeof raw[6] === "number" ? raw[6] : null,
  components: [...String(raw[7] ?? "")],
  phonetic: raw[8] === null ? null : String(raw[8]),
  cue: raw[9] === null ? null : String(raw[9]),
  gloss: String(raw[10] ?? ""),
}));

const byHanzi = new Map(rows.map((row) => [row.hanzi, row]));

const IDS_OPERATORS = /[\u2ff0-\u2fff\u31c0-\u31ef\ufe00-\ufe0f]/u;

describe("character index", () => {
  it("covers every character in the HSK spine", () => {
    const missing = spine.filter((entry) => !byHanzi.has(entry.hanzi));
    assert.equal(
      missing.length,
      0,
      `spine characters missing from the index: ${missing.slice(0, 10).map((m) => m.hanzi).join("")}`,
    );
  });

  it("keeps rows in ascending frequency order, unranked last", () => {
    let last = Number.NEGATIVE_INFINITY;
    let sawUnranked = false;
    for (const row of rows) {
      if (row.frequencyRank === null) {
        sawUnranked = true;
        continue;
      }
      assert.equal(
        sawUnranked,
        false,
        `ranked character ${row.hanzi} appeared after an unranked one`,
      );
      assert.ok(
        row.frequencyRank >= last,
        `${row.hanzi} (${row.frequencyRank}) breaks ascending order after ${last}`,
      );
      last = row.frequencyRank;
    }
  });

  it("gives the most frequent characters first", () => {
    const head = rows.slice(0, 10).map((row) => row.hanzi);
    for (const expected of ["的", "了", "我", "是", "在", "不", "有"]) {
      assert.ok(
        head.includes(expected),
        `expected ${expected} among the ten most frequent characters, saw ${head.join("")}`,
      );
    }
  });

  it("never emits an IDS operator as a component", () => {
    const polluted = rows.filter((row) => row.components.some((part) => IDS_OPERATORS.test(part)));
    assert.equal(polluted.length, 0, `IDS operators leaked into ${polluted[0]?.hanzi ?? ""}`);
  });

  it("records strokes and a radical for essentially every character", () => {
    const withStrokes = rows.filter((row) => row.strokes !== null).length;
    const withRadical = rows.filter((row) => row.radical !== null).length;
    assert.ok(
      withStrokes > rows.length * 0.95,
      `only ${withStrokes}/${rows.length} characters have a stroke count`,
    );
    assert.ok(
      withRadical > rows.length * 0.95,
      `only ${withRadical}/${rows.length} characters have a radical`,
    );
  });

  it("does not attach a phonetic cue that means nothing", () => {
    const bogus = rows.filter((row) => row.cue === "none");
    assert.equal(bogus.length, 0, `cue "none" was stored for ${bogus[0]?.hanzi ?? ""}`);
    const orphanCue = rows.filter((row) => row.phonetic !== null && row.cue === null);
    assert.equal(orphanCue.length, 0, "a phonetic component was stored without a cue");
  });

  it("uses only the five documented cue kinds", () => {
    const allowed = new Set(["exact", "syllable", "initial", "final"]);
    const bad = rows.filter((row) => row.cue !== null && !allowed.has(row.cue));
    assert.equal(bad.length, 0, `unexpected cue ${bad[0]?.cue ?? ""} on ${bad[0]?.hanzi ?? ""}`);
  });
});

describe("character graph", () => {
  it("has an entry for every HSK character", () => {
    const missing = spine.filter((entry) => !graph.entries[entry.hanzi]);
    assert.equal(missing.length, 0, `missing: ${missing.slice(0, 10).map((m) => m.hanzi).join("")}`);
  });

  it("decomposes 清 into its water radical and its sound part", () => {
    const entry = graph.entries["清"];
    assert.ok(entry, "清 is a core HSK character and must be present");
    const components = entry.components.map((component) => component.char);
    assert.ok(components.includes("青"), `expected 青 in ${components.join("")}`);
    assert.equal(entry.phonetic?.char, "青");
    // 清 qīng and 青 qīng carry the same tone, so this is a full reading.
    assert.equal(entry.phonetic?.cue, "exact");
  });

  it("marks the meaning part as semantic", () => {
    const entry = graph.entries["清"];
    const semantic = entry.components.filter((component) => component.role === "semantic");
    assert.equal(semantic.length, 1);
    // The graph shows the drawn form (氵); the index records the Kangxi radical (水).
    assert.ok(
      semantic[0].char === "氵" || semantic[0].char === "水",
      `expected the water component, saw ${semantic[0].char}`,
    );
  });

  it("builds a phonetic family around a shared component", () => {
    const family = graph.entries["清"]?.family ?? [];
    for (const member of ["清", "请", "晴", "情"]) {
      assert.ok(family.includes(member), `expected ${member} in the 青 family, saw ${family.join("")}`);
    }
  });

  it("never stores a phonetic relationship with no cue", () => {
    const bad = Object.entries(graph.entries).filter(
      ([, entry]) => entry.phonetic && entry.phonetic.cue === "none",
    );
    assert.equal(bad.length, 0, `stored a "none" cue for ${bad[0]?.[0] ?? ""}`);
  });

  it("gives every character a plain English gloss", () => {
    const jargon =
      /\b(classifier|particle|numeral|interjection|transitive|intransitive|pronoun|auxiliary|suffix|prefix|adverb|preposition|conjunction)\b|\(coll\.\)|\(old\)|\(dialect\)|\betc\./i;
    const offenders = rows.filter((row) => jargon.test(row.gloss));
    assert.equal(
      offenders.length,
      0,
      `dictionary grammar labels reached the gloss for ${offenders
        .slice(0, 5)
        .map((row) => `${row.hanzi} (${row.gloss})`)
        .join(", ")}`,
    );
    const graphOffenders = Object.entries(graph.entries).flatMap(([hanzi, entry]) =>
      entry.gloss.filter((gloss) => jargon.test(gloss)).map((gloss) => `${hanzi} (${gloss})`),
    );
    assert.equal(
      graphOffenders.length,
      0,
      `dictionary grammar labels reached the graph gloss: ${graphOffenders.slice(0, 5).join(", ")}`,
    );
  });

  it("never prefers dictionary furniture over a real meaning", () => {
    const furniture = /^(another form of|old form of|variant of|old variant|archaic variant|see |surname |abbr\.|used in |Taiwan pr)/i;
    for (const [hanzi, entry] of Object.entries(graph.entries)) {
      const primary = entry.gloss[0];
      if (primary === undefined || !furniture.test(primary)) continue;
      // A bound morpheme with no standalone sense (玻 as in 玻璃) honestly has
      // only "see X". The bug is discarding a real sense to show that instead.
      const real = entry.gloss.slice(1).find((gloss) => !furniture.test(gloss));
      assert.equal(
        real,
        undefined,
        `${hanzi} leads with "${primary}" but had a real meaning available: ${real}`,
      );
    }
  });
});
