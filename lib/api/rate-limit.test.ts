import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

import { clientAddress, createRateLimiter } from "./rate-limit";

const ROOT = new URL("../../", import.meta.url).pathname;

function clock(start = 0) {
  let at = start;
  return {
    now: () => at,
    advance(ms: number) {
      at += ms;
    },
  };
}

describe("rate limiter", () => {
  it("allows the limit and refuses the next request in the window", () => {
    const time = clock();
    const limiter = createRateLimiter({ limit: 3, windowMs: 60_000, now: time.now });

    assert.deepEqual(limiter.check("a"), { ok: true, remaining: 2, retryAfterSeconds: 0 });
    assert.equal(limiter.check("a").remaining, 1);
    assert.equal(limiter.check("a").remaining, 0);

    const refused = limiter.check("a");
    assert.equal(refused.ok, false);
    assert.equal(refused.remaining, 0);
    assert.equal(refused.retryAfterSeconds, 60);
  });

  it("counts keys independently", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000, now: clock().now });
    assert.equal(limiter.check("a").ok, true);
    assert.equal(limiter.check("b").ok, true);
    assert.equal(limiter.check("a").ok, false);
  });

  it("resets when the window ends", () => {
    const time = clock();
    const limiter = createRateLimiter({ limit: 2, windowMs: 1000, now: time.now });
    limiter.check("a");
    limiter.check("a");
    assert.equal(limiter.check("a").ok, false);

    time.advance(1000);
    assert.equal(limiter.check("a").ok, true);
  });

  it("reports the seconds left, not the window length, on a partial wait", () => {
    const time = clock();
    const limiter = createRateLimiter({ limit: 1, windowMs: 10_000, now: time.now });
    limiter.check("a");
    time.advance(7_500);
    assert.equal(limiter.check("a").retryAfterSeconds, 3);
  });

  it("sweeps expired keys instead of growing without bound", () => {
    const time = clock();
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000, now: time.now });
    for (let index = 0; index < 20; index += 1) limiter.check(`key-${index}`);
    assert.equal(limiter.size(), 20);

    time.advance(1001);
    limiter.check("fresh");
    assert.equal(limiter.size(), 1, "expired windows should be dropped when the map is swept");
  });
});

describe("client address", () => {
  const request = (headers: Record<string, string>) =>
    new Request("http://localhost/api/test", { headers });

  it("prefers the platform's header, which a client cannot overwrite", () => {
    assert.equal(
      clientAddress(
        request({
          "x-vercel-forwarded-for": "198.51.100.4",
          "x-forwarded-for": "203.0.113.7, 198.51.100.4",
        }),
      ),
      "198.51.100.4",
    );
  });

  it("reads the last hop of a forwarded chain, not the one the client forged", () => {
    assert.equal(
      clientAddress(request({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" })),
      "10.0.0.1",
    );
  });

  it("falls back to x-real-ip", () => {
    assert.equal(clientAddress(request({ "x-real-ip": "203.0.113.8" })), "203.0.113.8");
  });

  it("has a shared bucket when the host provides neither", () => {
    assert.equal(clientAddress(request({})), "unknown");
  });
});

/**
 * A route that can spend money is a route that needs a ceiling. This walks the
 * API tree rather than naming files, so a new endpoint that reaches a provider
 * fails here instead of on the invoice. The markers are the calls that leave
 * the process: the provider keys, the agent factories, and the graders.
 */
describe("every spending route is rate limited", () => {
  const SPENDS = /DEEPSEEK_API_KEY|ELEVENLABS_API_KEY|AZURE_SPEECH_KEY|createChatAgent|generateSpeech\(|runTurn\(|MessageAnalyzer|CompositionAssistant/;

  function routes(dir: string, found: string[] = []): string[] {
    for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
      const path = `${dir}/${entry.name}`;
      if (entry.isDirectory()) routes(path, found);
      else if (entry.name === "route.ts") found.push(path);
    }
    return found;
  }

  it("finds the routes it is supposed to check", () => {
    const spending = routes("app/api").filter((file) =>
      SPENDS.test(readFileSync(join(ROOT, file), "utf8")),
    );
    assert.ok(
      spending.length >= 4,
      `only ${spending.length} spending routes found; the marker list has drifted`,
    );
  });

  it("limits them", () => {
    const unguarded = routes("app/api")
      .filter((file) => SPENDS.test(readFileSync(join(ROOT, file), "utf8")))
      .filter((file) => !readFileSync(join(ROOT, file), "utf8").includes("createRateLimiter("));
    assert.deepEqual(
      unguarded,
      [],
      "These routes can call a paid provider without a rate limit:\n" + unguarded.join("\n"),
    );
  });
});
