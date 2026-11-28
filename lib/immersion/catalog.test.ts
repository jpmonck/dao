import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  IMMERSION_RESOURCES,
  LEVEL_COPY,
  KIND_COPY,
  resourcesByKind,
} from "./catalog";

/**
 * The immersion page is a hand-maintained list of external links, which is
 * exactly the kind of thing that rots quietly. These tests catch the failure
 * modes that matter: a dead-looking URL, a duplicate id, an uncategorised
 * resource, or a link that tries to embed someone else's player.
 */

describe("immersion catalog", () => {
  it("has unique ids, half of which would break React keys", () => {
    const ids = IMMERSION_RESOURCES.map((resource) => resource.id);
    assert.equal(new Set(ids).size, ids.length, `duplicate id in ${ids.join(", ")}`);
  });

  it("only links to https or http, never a relative or embed URL", () => {
    for (const resource of IMMERSION_RESOURCES) {
      assert.match(
        resource.url,
        /^https?:\/\//,
        `${resource.id} is not an absolute web URL: ${resource.url}`,
      );
      // Embedding someone else's player is both a licensing problem and a page
      // that breaks when they move a stream.
      assert.ok(
        !/\/embed\//.test(resource.url),
        `${resource.id} points at an embed endpoint`,
      );
    }
  });

  it("gives every resource a level, a cost and something to say", () => {
    for (const resource of IMMERSION_RESOURCES) {
      assert.ok(
        resource.level in LEVEL_COPY,
        `${resource.id} has unknown level ${resource.level}`,
      );
      assert.ok(
        resource.cost === "free" || resource.cost === "freemium",
        `${resource.id} has unknown cost ${resource.cost}`,
      );
      assert.ok(resource.name.trim().length > 0, `${resource.id} has no name`);
      assert.ok(resource.what.trim().length > 20, `${resource.id} has a stub description`);
      assert.ok(resource.how.trim().length > 20, `${resource.id} has no usage guidance`);
    }
  });

  it("groups every resource exactly once", () => {
    const total = resourcesByKind().reduce((sum, group) => sum + group.items.length, 0);
    assert.equal(total, IMMERSION_RESOURCES.length);
    for (const group of resourcesByKind()) {
      assert.ok(group.items.length > 0, `group ${group.kind} is empty`);
      assert.ok(group.kind in KIND_COPY, `group ${group.kind} has no title`);
      assert.ok(
        group.items.every((item) => item.kind === group.kind),
        `group ${group.kind} contains a mismatched item`,
      );
    }
  });

  it("has pinyin wherever it shows a Chinese name", () => {
    for (const resource of IMMERSION_RESOURCES) {
      if (resource.hanzi.length === 0) {
        assert.equal(
          resource.pinyin,
          "",
          `${resource.id} has pinyin with no hanzi to sit under`,
        );
        continue;
      }
      assert.ok(
        resource.pinyin.trim().length > 0,
        `${resource.id} shows "${resource.hanzi}" with no pinyin`,
      );
      // Tone marks or nothing: a pinyin field full of digits is a build slip.
      assert.ok(
        !/\d/.test(resource.pinyin),
        `${resource.id} uses numbered pinyin instead of tone marks: ${resource.pinyin}`,
      );
    }
  });

  it("covers the registers a learner actually needs", () => {
    const kinds = new Set(IMMERSION_RESOURCES.map((resource) => resource.kind));
    for (const required of ["live", "audio", "reading", "reference"]) {
      assert.ok(kinds.has(required as never), `no ${required} resources at all`);
    }
    const levels = new Set(IMMERSION_RESOURCES.map((resource) => resource.level));
    // A list that is all native-level is a list nobody can start on.
    assert.ok(levels.size >= 2, "every resource is the same difficulty");
  });
});
