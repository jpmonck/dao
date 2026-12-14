import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import type {
  CharacterEntry,
  GrammarPoint,
  SpineManifest,
  Task,
  Topic,
  Unit,
  Word,
} from "../content/schema";
import { validateSpine, type SpinePacks } from "../lib/content/validate";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const GENERATED = path.join(ROOT, "content", "generated");

function readPack<T>(name: string): T {
  return JSON.parse(fs.readFileSync(path.join(GENERATED, `${name}.json`), "utf8")) as T;
}

/** The real generated spine, loaded once and never mutated. */
const realPacks: SpinePacks = {
  words: readPack<Word[]>("words"),
  characters: readPack<CharacterEntry[]>("characters"),
  grammar: readPack<GrammarPoint[]>("grammar"),
  tasks: readPack<Task[]>("tasks"),
  topics: readPack<Topic[]>("topics"),
  units: readPack<Unit[]>("units"),
  manifest: readPack<SpineManifest>("manifest"),
};

function corruptedPacks(): SpinePacks {
  return structuredClone(realPacks);
}

function allErrors(packs: SpinePacks): string {
  return validateSpine(packs).errors.join("\n");
}

test("the real spine validates with zero errors", () => {
  const report = validateSpine(realPacks);
  assert.deepEqual(report.errors, []);
});

test("duplicate unit id is reported as a hard error", () => {
  const packs = corruptedPacks();
  packs.units.push({ ...packs.units[0] });

  const errors = allErrors(packs);
  assert.match(errors, /duplicate unit id "hsk1-u001"/);
});

test("a unit referencing a missing word is reported", () => {
  const packs = corruptedPacks();
  packs.units[0].wordIds.push("w99999");

  const errors = allErrors(packs);
  assert.match(errors, /unit "hsk1-u001" references missing word "w99999"/);
});

test("a pinyinNumeric mismatch is reported", () => {
  const packs = corruptedPacks();
  packs.words[0].pinyinNumeric = "ai3"; // 爱 is ai4

  const errors = allErrors(packs);
  assert.match(errors, /word "w00001" pinyinNumeric "ai3"/);
  assert.match(errors, /ai4/);
});

test("a digit in hanzi is reported", () => {
  const packs = corruptedPacks();
  packs.words[0].hanzi = "爱1";

  const errors = allErrors(packs);
  assert.match(errors, /word "w00001" hanzi "爱1" contains a digit/);
});

test("a manifest count mismatch is reported", () => {
  const packs = corruptedPacks();
  packs.manifest.counts.words += 1;

  const errors = allErrors(packs);
  assert.match(errors, /manifest\.counts\.words/);
});

test("a non-contiguous unit index is reported", () => {
  const packs = corruptedPacks();
  packs.units[1].index = 5; // was 2

  const errors = allErrors(packs);
  assert.match(errors, /unit "hsk1-u002" has index 5/);
  assert.match(errors, /contiguous from 1/);
});

test("the real glosses carry no dictionary reference notation", () => {
  const report = validateSpine(realPacks);
  assert.deepEqual(report.warnings, []);
});

test("a gloss with bracketed pinyin or a cross-reference is reported", () => {
  const packs = corruptedPacks();
  const target = packs.words.find((word) => word.meanings.length > 0);
  assert.ok(target);
  target!.meanings = ["see 恆星系|恒星系[heng2 xing1 xi4]"];
  const warnings = validateSpine(packs).warnings.join("\n");
  assert.match(warnings, /dictionary reference notation as a gloss/);
});
