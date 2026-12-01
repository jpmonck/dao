import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, it } from "node:test";

import { NextRequest } from "next/server";

import { updateSession } from "./middleware";

const ROOT = new URL("../../", import.meta.url).pathname;

/**
 * The proxy runs on every request. Two things are worth pinning:
 *
 *  - a request with no session cookie must not construct a client or call the
 *    auth server (the anonymous learner is the default learner);
 *  - the dashboard gate must still work without a cookie, because that branch
 *    returns before the client exists.
 */
describe("session refresh", () => {
  const saved: Record<string, string | undefined> = {};

  beforeEach(() => {
    saved.url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    saved.key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_publishable_0123456789abcdefghij";
  });

  afterEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = saved.url;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = saved.key;
  });

  it("sends an anonymous reader of the dashboard to sign in", async () => {
    const response = await updateSession(new NextRequest("http://localhost/dashboard"));
    assert.equal(response.status, 307);
    assert.match(response.headers.get("location") ?? "", /\/auth\/login$/);
  });

  it("lets an anonymous reader have every content page", async () => {
    for (const path of ["/today", "/hsk/1", "/hsk/unit/hsk1-u001", "/review", "/exam/hsk1-mock-a"]) {
      const response = await updateSession(new NextRequest(`http://localhost${path}`));
      assert.equal(response.headers.get("location"), null, `${path} was redirected`);
    }
  });

  it("does not reach for the auth client without a session cookie", async () => {
    const source = readFileSync(`${ROOT}lib/supabase/middleware.ts`, "utf8");
    const skip = source.indexOf("hasSessionCookie(request.headers.get(\"cookie\")");
    const client = source.indexOf("createServerClient(");
    assert.ok(skip > 0, "the no-cookie short circuit is gone");
    assert.ok(skip < client, "the client is constructed before the cookie is checked");
  });

  it("verifies claims locally instead of a round trip per request", async () => {
    const source = readFileSync(`${ROOT}lib/supabase/middleware.ts`, "utf8");
    assert.match(
      source,
      /auth\.getClaims\(\)/,
      "the proxy went back to getUser(), which spends an Auth round trip on every request",
    );
    const gate = source.indexOf('startsWith("/dashboard")');
    const authoritative = source.indexOf("auth.getUser()");
    assert.ok(gate > 0, "the dashboard gate is gone");
    assert.ok(
      authoritative === -1 || authoritative > gate,
      "the proxy calls getUser() outside the dashboard gate",
    );
  });
});
