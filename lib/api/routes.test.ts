import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { NextRequest } from "next/server";

import { GET as characters } from "@/app/api/characters/route";
import { GET as tone } from "@/app/api/drills/tone/route";
import { POST as grade } from "@/app/api/exam/[paperId]/grade/route";
import { GET as lesson } from "@/app/api/hsk/lesson/[unitId]/route";
import { GET as search } from "@/app/api/hsk/search/route";
import { GET as units } from "@/app/api/hsk/units/route";
import { GET as unit } from "@/app/api/hsk/units/[unitId]/route";
import { GET as words } from "@/app/api/hsk/words/route";
import { GET as placement } from "@/app/api/placement/route";
import { GET as plan } from "@/app/api/plan/route";
import { buildPaper } from "@/lib/exam/paper";

/**
 * Behaviour tests for the public content API.
 *
 * The master plan's S0 says the routes are gated by typecheck and build rather
 * than by behaviour. These are the routes that need no session and no
 * database, so they can be called as functions: the same handler the server
 * runs, with a real `NextRequest`.
 *
 * What is worth pinning here is not "it returns 200" but the promises the
 * comments make: bounded `limit`, a 400 rather than a silent default, one
 * deterministic payload per seed, and cache headers on the content that is
 * meant to be cached at the edge.
 */

function get(url: string): NextRequest {
  return new NextRequest(url);
}

async function json<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

describe("GET /api/hsk/search", () => {
  it("returns nothing for an empty query rather than the whole corpus", async () => {
    const response = await search(get("http://localhost/api/hsk/search?q="));
    assert.equal(response.status, 200);
    const body = await json<{ count: number; results: unknown[] }>(response);
    assert.equal(body.count, 0);
    assert.deepEqual(body.results, []);
  });

  it("finds a word by its English gloss", async () => {
    const body = await json<{ count: number; results: Array<{ hanzi: string }> }>(
      await search(get("http://localhost/api/hsk/search?q=hello")),
    );
    assert.ok(body.count > 0, "no result for 'hello'; the gloss index has drifted");
    assert.ok(body.results.every((hit) => typeof hit.hanzi === "string" && hit.hanzi.length > 0));
  });

  it("caps the page size no matter what the caller asks for", async () => {
    const body = await json<{ count: number }>(
      await search(get("http://localhost/api/hsk/search?q=e&limit=999999")),
    );
    assert.ok(body.count <= 100, `limit was not clamped: ${body.count}`);
  });

  it("is cacheable at the edge", async () => {
    const response = await search(get("http://localhost/api/hsk/search?q=book"));
    assert.match(response.headers.get("cache-control") ?? "", /s-maxage=3600/);
  });
});

describe("GET /api/hsk/words", () => {
  it("defaults to band 1 and a bounded page", async () => {
    const body = await json<{ band: number; count: number; words: Array<{ band: number }> }>(
      await words(get("http://localhost/api/hsk/words")),
    );
    assert.equal(body.band, 1);
    assert.ok(body.count > 0 && body.count <= 40);
    assert.ok(body.words.every((word) => word.band === 1));
  });

  it("treats an unknown band as band 1 instead of failing", async () => {
    const body = await json<{ band: number }>(await words(get("http://localhost/api/hsk/words?band=9")));
    assert.equal(body.band, 1);
  });

  it("clamps a negative limit and a negative offset", async () => {
    const body = await json<{ count: number; offset: number }>(
      await words(get("http://localhost/api/hsk/words?limit=-5&offset=-3")),
    );
    assert.equal(body.offset, 0);
    assert.ok(body.count >= 1, "a negative limit produced an empty page");
  });

  it("never returns more than 200 words", async () => {
    const body = await json<{ count: number }>(await words(get("http://localhost/api/hsk/words?limit=999999")));
    assert.ok(body.count <= 200);
  });
});

describe("GET /api/hsk/units", () => {
  it("lists every unit when no band is given", async () => {
    const body = await json<Array<{ id: string; band: number }>>(await units(get("http://localhost/api/hsk/units")));
    assert.equal(body.length, 175);
  });

  it("filters by band", async () => {
    const body = await json<Array<{ band: number }>>(await units(get("http://localhost/api/hsk/units?band=3")));
    assert.ok(body.length > 0);
    assert.ok(body.every((entry) => entry.band === 3));
  });

  it("rejects a band that does not exist instead of guessing", async () => {
    const response = await units(get("http://localhost/api/hsk/units?band=99"));
    assert.equal(response.status, 400);
  });
});

describe("GET /api/hsk/units/[unitId]", () => {
  it("returns a known unit with its words", async () => {
    const response = await unit(get("http://localhost/api/hsk/units/hsk1-u001"), {
      params: Promise.resolve({ unitId: "hsk1-u001" }),
    });
    assert.equal(response.status, 200);
    const body = await json<{ unit: { id: string }; words: unknown[] }>(response);
    assert.equal(body.unit.id, "hsk1-u001");
    assert.ok(body.words.length > 0, "the unit arrived without words");
  });

  it("is a 404 for an unknown unit, not an empty 200", async () => {
    const response = await unit(get("http://localhost/api/hsk/units/not-a-unit"), {
      params: Promise.resolve({ unitId: "not-a-unit" }),
    });
    assert.equal(response.status, 404);
  });
});

describe("GET /api/hsk/lesson/[unitId]", () => {
  it("returns counts only when asked for meta", async () => {
    const response = await lesson(get("http://localhost/api/hsk/lesson/hsk1-u001?meta=1"), {
      params: Promise.resolve({ unitId: "hsk1-u001" }),
    });
    assert.equal(response.status, 200);
    const body = await json<{ unitId: string; segments: number; totalMs: number }>(response);
    assert.equal(body.unitId, "hsk1-u001");
    assert.ok(body.segments > 0);
    assert.ok(body.totalMs > 0);
  });

  it("does not resolve a path traversal out of the content directory", async () => {
    const response = await lesson(get("http://localhost/api/hsk/lesson/..%2F..%2Fpackage.json"), {
      params: Promise.resolve({ unitId: "../../package.json" }),
    });
    assert.equal(response.status, 404);
  });
});

describe("GET /api/drills/tone", () => {
  it("is deterministic for a seed", async () => {
    const first = await json(await tone(get("http://localhost/api/drills/tone?count=6&seed=42&band=1")));
    const second = await json(await tone(get("http://localhost/api/drills/tone?count=6&seed=42&band=1")));
    assert.deepEqual(first, second);
  });

  it("changes the set when the seed changes", async () => {
    const first = await json<{ trials: unknown[] }>(await tone(get("http://localhost/api/drills/tone?count=10&seed=1")));
    const second = await json<{ trials: unknown[] }>(await tone(get("http://localhost/api/drills/tone?count=10&seed=2")));
    assert.notDeepEqual(first.trials, second.trials);
  });

  it("rejects nonsense instead of substituting a default", async () => {
    for (const query of ["count=0", "count=41", "band=8", "band=abc", "seed=nan", "syllables=3"]) {
      const response = await tone(get(`http://localhost/api/drills/tone?${query}`));
      assert.equal(response.status, 400, `${query} should be a 400`);
    }
  });
});

describe("GET /api/placement", () => {
  it("ships options without a correct-answer flag", async () => {
    const body = await json<{ items: Array<{ options: Array<Record<string, unknown>> }> }>(
      await placement(get("http://localhost/api/placement?band=1&count=20&seed=1")),
    );
    assert.ok(body.items.length > 0);
    for (const item of body.items) {
      for (const option of item.options) {
        assert.equal("correct" in option, false, "an option carries a correctness flag on the wire");
        assert.equal("answerIndex" in option, false);
      }
    }
  });

  it("is deterministic for a given band, count and seed", async () => {
    const url = "http://localhost/api/placement?band=2&count=20&seed=7";
    assert.deepEqual(await json(await placement(get(url))), await json(await placement(get(url))));
  });

  it("rejects a band or a count outside the supported range", async () => {
    for (const query of ["band=0", "band=8", "count=0", "count=101", "seed=1.5"]) {
      const response = await placement(get(`http://localhost/api/placement?${query}`));
      assert.equal(response.status, 400, `${query} should be a 400`);
    }
  });
});

describe("GET /api/characters", () => {
  it("searches every character with a meaning, signed out", async () => {
    const body = await json<{ count: number; results: Array<{ hanzi: string; gloss: string }> }>(
      await characters(get("http://localhost/api/characters?q=%E4%BD%A0")),
    );
    assert.ok(body.count > 0, "no character returned for 你");
    assert.ok(body.results.every((hit) => typeof hit.hanzi === "string" && hit.gloss.length > 0));
  });

  it("returns an empty page for an empty query", async () => {
    const body = await json<{ count: number }>(await characters(get("http://localhost/api/characters?q=")));
    assert.equal(body.count, 0);
  });
});

describe("GET /api/plan", () => {
  it("keeps the plan inside a sane budget", async () => {
    const body = await json<{ blocks: Array<{ minutes: number }>; totalMinutes: number }>(
      await plan(get("http://localhost/api/plan?minutes=1e9")),
    );
    assert.ok(body.blocks.length > 0);
    assert.ok(body.totalMinutes <= 120, `budget was not clamped: ${body.totalMinutes}`);
  });

  it("still offers something for zero minutes rather than an empty day", async () => {
    const body = await json<{ blocks: unknown[] }>(await plan(get("http://localhost/api/plan?minutes=0")));
    assert.ok(body.blocks.length > 0);
  });

  it("is never cached", async () => {
    const response = await plan(get("http://localhost/api/plan?minutes=20"));
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  });
});

describe("POST /api/exam/[paperId]/grade", () => {
  const paperId = "hsk1-mock-a";

  function post(body: unknown, routeId = paperId) {
    return grade(
      new Request(`http://localhost/api/exam/${routeId}/grade`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ paperId: routeId }) },
    );
  }

  it("marks a perfect submission as a pass", async () => {
    const paper = buildPaper(paperId);
    const responses: Record<string, string> = {};
    for (const section of paper.sections) {
      for (const item of section.items) {
        // The test may read the key; the wire must not.
        const answer = (item as { answerIndex?: number; answer?: string }).answerIndex;
        responses[item.id] =
          typeof answer === "number" ? String(answer) : ((item as { answer?: string }).answer ?? "");
      }
    }
    const response = await post({ paperId, responses });
    assert.equal(response.status, 200);
    const body = await json<{ share: number; passed: boolean; items: unknown[] }>(response);
    assert.equal(body.share, 1, "a paper built from its own key did not score 1");
    assert.equal(body.passed, true);
    assert.equal(body.items.length, paper.sections.reduce((sum, section) => sum + section.items.length, 0));
  });

  it("marks a blank paper as zero without throwing", async () => {
    const response = await post({ paperId, responses: {} });
    assert.equal(response.status, 200);
    const body = await json<{ share: number }>(response);
    assert.equal(body.share, 0);
  });

  it("rejects a body that names a different paper", async () => {
    const response = await post({ paperId: "hsk2-mock-a", responses: {} });
    assert.equal(response.status, 400);
  });

  it("rejects a paper that does not exist", async () => {
    const response = await post({ paperId: "hsk9-mock-z", responses: {} }, "hsk9-mock-z");
    assert.equal(response.status, 404);
  });

  it("rejects malformed bodies with a 400, never a 500", async () => {
    for (const body of ["", "{oops", "null", "[]", "7"]) {
      const response = await grade(
        new Request(`http://localhost/api/exam/${paperId}/grade`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body,
        }),
        { params: Promise.resolve({ paperId }) },
      );
      assert.equal(response.status, 400, `${JSON.stringify(body)} should be a 400`);
    }
  });

  it("refuses a body over the byte ceiling before parsing it", async () => {
    const response = await post({ paperId, responses: {}, padding: "x".repeat(300 * 1024) });
    assert.equal(response.status, 413);
  });

  it("refuses an oversized submission", async () => {
    const responses: Record<string, string> = {};
    for (let i = 0; i < 501; i++) responses[`x.${i}`] = "1";
    const response = await post({ paperId, responses });
    assert.equal(response.status, 413);
  });

  it("is never cached", async () => {
    const response = await post({ paperId, responses: {} });
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  });
});
