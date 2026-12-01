import assert from "node:assert/strict";
import test from "node:test";

import {
  DECOMPOSED_CHARACTERS,
  DECOMPOSITION_COUNT,
  buildableCharacters,
  decompositionFor,
} from "@/lib/practice/decompositions";
import { RADICALS, findRadical } from "@/lib/practice/radicals";

const TAUGHT = new Set(RADICALS.flatMap((entry) => entry.common_characters));

test("every decomposition uses only radicals the app teaches", () => {
  for (const character of DECOMPOSED_CHARACTERS) {
    const components = decompositionFor(character);
    assert.ok(components, `${character} is in the table but not readable`);
    for (const component of components) {
      assert.ok(
        findRadical(component),
        `${character} is built from ${component}, which is not a radical in the corpus`,
      );
    }
  }
});

test("every decomposed character is one the corpus actually presents", () => {
  for (const character of DECOMPOSED_CHARACTERS) {
    assert.ok(
      TAUGHT.has(character),
      `${character} cannot be built in the drill: no radical lists it`,
    );
  }
});

test("a decomposition is at least two pieces", () => {
  for (const character of DECOMPOSED_CHARACTERS) {
    const components = decompositionFor(character) ?? [];
    assert.ok(components.length >= 2, `${character} has ${components.length} piece(s)`);
  }
});

test("the builder has work to do for a decent share of the corpus", () => {
  const withBuildable = RADICALS.filter(
    (entry) => buildableCharacters(entry.common_characters).length > 0,
  );
  assert.ok(
    withBuildable.length >= 20,
    `only ${withBuildable.length} radicals have a buildable character`,
  );
  assert.ok(DECOMPOSITION_COUNT >= 30, `${DECOMPOSITION_COUNT} decompositions is too thin`);
});

test("the gate can fail", () => {
  // A component that is not a radical must be rejected by the loader's check.
  // This mirrors that check rather than re-importing the module with bad data.
  const bogus = ["尔"];
  const rejected = bogus.every((component) => findRadical(component) === null);
  assert.ok(rejected, "尔 is not in the corpus, so the check has teeth");
});
