import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

import {
  createClient,
  createOptionalClient,
} from "./client";
import { readSupabaseConfig, supabaseConfigured } from "./configured";
import { isUnavailableClient } from "./unavailable";

/**
 * Supabase is optional.
 *
 * The regression these tests pin: `createBrowserClient(undefined, undefined)`
 * throws, `MainNav` lives in the root layout, and so a deployment without
 * Supabase answered 500 on every route — including the free lessons that must
 * render for anonymous readers. Absence of an auth provider is a normal state,
 * and the factories have to say so with `null`/a disabled stand-in.
 *
 * Node 20 has no global WebSocket, and supabase-js refuses to construct a
 * client without one. That is a test-environment gap, not a product one.
 */

const ROOT = new URL("../..", import.meta.url).pathname;

const URL_KEY = "NEXT_PUBLIC_SUPABASE_URL";
const ANON_KEY = "NEXT_PUBLIC_SUPABASE_ANON_KEY";

const VALID_URL = "https://example.supabase.co";
const VALID_KEY = "sb_publishable_test_key_0000000000000000";

let savedUrl: string | undefined;
let savedKey: string | undefined;

function installWebSocketStub() {
  const global = globalThis as { WebSocket?: unknown };
  if (typeof global.WebSocket === "undefined") global.WebSocket = class {};
}

beforeEach(() => {
  savedUrl = process.env[URL_KEY];
  savedKey = process.env[ANON_KEY];
  installWebSocketStub();
  delete process.env[URL_KEY];
  delete process.env[ANON_KEY];
});

afterEach(() => {
  if (savedUrl === undefined) delete process.env[URL_KEY];
  else process.env[URL_KEY] = savedUrl;
  if (savedKey === undefined) delete process.env[ANON_KEY];
  else process.env[ANON_KEY] = savedKey;
});

function withConfig(url: string | undefined, key: string | undefined) {
  if (url === undefined) delete process.env[URL_KEY];
  else process.env[URL_KEY] = url;
  if (key === undefined) delete process.env[ANON_KEY];
  else process.env[ANON_KEY] = key;
}

describe("supabase configuration", () => {
  it("reports unconfigured when the variables are absent", () => {
    assert.equal(readSupabaseConfig(), null);
    assert.equal(supabaseConfigured(), false);
  });

  it("treats placeholders and malformed values as absent", () => {
    const malformed: Array<[string, string]> = [
      ["undefined", "undefined"],
      ["https://your-project.supabase.co", "your-anon-key"],
      ["not-a-url", VALID_KEY],
      [VALID_URL, "short"],
      ["ftp://example.com", VALID_KEY],
      [VALID_URL, ""],
    ];
    for (const [url, key] of malformed) {
      withConfig(url, key);
      assert.equal(readSupabaseConfig(), null, `should reject ${url} / ${key}`);
      assert.equal(supabaseConfigured(), false);
    }
  });

  it("returns the credentials when both variables are usable", () => {
    withConfig(` ${VALID_URL} `, ` ${VALID_KEY} `);
    assert.deepEqual(readSupabaseConfig(), {
      url: VALID_URL,
      anonKey: VALID_KEY,
    });
    assert.equal(supabaseConfigured(), true);
  });
});

describe("browser client factory", () => {
  it("returns null instead of throwing when accounts are not configured", () => {
    assert.doesNotThrow(() => createOptionalClient());
    assert.equal(createOptionalClient(), null);
  });

  it("returns a real client when the credentials are present", () => {
    withConfig(VALID_URL, VALID_KEY);
    const client = createOptionalClient();
    assert.ok(client);
    assert.equal(isUnavailableClient(client), false);
    assert.equal(typeof client.auth.getUser, "function");
    assert.equal(typeof client.from, "function");
  });

  it("does not throw on malformed credentials", () => {
    withConfig("not-a-url", "short");
    assert.doesNotThrow(() => createOptionalClient());
    assert.equal(createOptionalClient(), null);
  });

  it("gives legacy call sites a disabled client, not null", async () => {
    const client = createClient();
    assert.ok(client);
    assert.equal(isUnavailableClient(client), true);

    // The two shapes older components read: a session lookup and a query.
    const { data: userData, error: userError } = await client.auth.getUser();
    assert.equal(userData.user, null);
    assert.equal(userError, null);

    const { data, error } = await client
      .from("user_progress")
      .select("*")
      .eq("user_id", "someone")
      .single();
    assert.equal(data, null);
    assert.ok(error, "writes and reads should explain that accounts are off");

    // Auth state must settle, or an avatar skeleton spins forever.
    const { data: { subscription } } = client.auth.onAuthStateChange(() => {});
    assert.doesNotThrow(() => subscription.unsubscribe());
    await client.auth.signOut();
  });
});

describe("the layout never assumes accounts exist", () => {
  it("main nav loads the account client only when a session exists", () => {
    const source = readFileSync(join(ROOT, "components/layout/main-nav.tsx"), "utf8");

    // The bar is on every page, so a static import would put ~250 kB of account
    // client in front of every anonymous reader of every free lesson.
    assert.doesNotMatch(
      source,
      /^\s*import\s[^;\n]*from\s+["']@\/lib\/supabase\/client["']/m,
      "the nav must import the account client on demand, not statically",
    );
    assert.match(source, /import\(["']@\/lib\/supabase\/client["']\)/);
    assert.match(source, /createOptionalClient\(\)/);

    // Ask the cheap question first: a learner with no session cookie has
    // nothing to read back.
    assert.match(source, /hasSessionCookie\(\)/);

    // No account system at all: there is nothing to wait for.
    assert.match(source, /if \(!configured\) \{\s*setLoading\(false\);\s*return;/);

    // The account slot must not render a signed-in avatar without a user, and
    // must not hide the sign-in links just because the library is still loading.
    assert.match(source, /\) : configured \? \(/);
  });

  it("never phrases on-device progress as gating", () => {
    const source = readFileSync(join(ROOT, "components/layout/main-nav.tsx"), "utf8");
    assert.match(
      source,
      /Progress is saved on this device\. An account only\s+carries it to other devices\./,
    );
    assert.doesNotMatch(source, /sign in to (continue|unlock|access|start|view)/i);
  });
});
