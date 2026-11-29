/**
 * The account system, when it is not installed.
 *
 * Dao's account system is optional: it exists only to carry progress between
 * devices. So "no Supabase project" is a normal configuration, not a failure.
 * `createClient` in this folder therefore returns `null` when the credentials
 * are absent — but the older call sites (classes that hold
 * `private supabase = createClient()` and components written before the
 * optional-client split) would crash on `null.auth`.
 *
 * This module is the smallest possible stand-in for those call sites: every
 * query resolves to an empty result with an explanatory error, session reads
 * report "signed out", and writes report that accounts are not set up. Nothing
 * here touches the network or the DOM, and nothing throws. A caller that cares
 * about the difference asks `createOptionalClient()` for the real answer; a
 * caller that just reads a session sees an anonymous learner, which is true.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

export const ACCOUNTS_UNAVAILABLE_MESSAGE =
  "Accounts aren't set up in this deployment. Your progress is still saved on this device.";

export type UnavailableSupabaseClient = SupabaseClient & {
  readonly accountsConfigured: false;
};

function unavailableError(): { name: string; message: string; code: string } {
  return {
    name: "AuthError",
    message: ACCOUNTS_UNAVAILABLE_MESSAGE,
    code: "ACCOUNTS_NOT_CONFIGURED",
  };
}

function emptyResult(): Record<string, unknown> {
  return {
    data: null,
    error: unavailableError(),
    count: null,
    status: 200,
    statusText: "OK",
  };
}

/**
 * A chainable query builder that resolves to an empty result at any point:
 * `.select()`, `.eq()`, `.order()`, `.single()` and friends all return the same
 * stand-in, and `await` yields `{ data: null, error }` instead of throwing.
 */
function unavailableQuery(): Record<string | symbol, unknown> {
  const result = emptyResult();
  let proxy: unknown;

  const target = function unavailableBuilder() {};
  proxy = new Proxy(target, {
    get(_target, property) {
      if (property === "then") {
        return (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
          Promise.resolve(result).then(resolve, reject);
      }
      if (property === "catch" || property === "finally") {
        return () => Promise.resolve(result);
      }
      if (property === "data") return result.data;
      if (property === "error") return result.error;
      if (property === "count") return result.count;
      if (property === "status") return result.status;
      if (property === "statusText") return result.statusText;
      if (property === Symbol.toStringTag) return "UnavailableSupabaseQuery";
      return () => proxy;
    },
    apply() {
      return proxy;
    },
  });

  return proxy as Record<string | symbol, unknown>;
}

function unavailableAuth(): Record<string | symbol, unknown> {
  const handlers: Record<string, (...args: unknown[]) => unknown> = {
    // An absent account system means nobody is signed in. This must resolve,
    // never reject, so a page's `loading` state always settles.
    getUser: async () => ({ data: { user: null }, error: null }),
    getSession: async () => ({ data: { session: null }, error: null }),
    onAuthStateChange: () => ({
      data: { subscription: { id: "unavailable", unsubscribe() {} } },
    }),
    signOut: async () => ({ error: null }),
  };

  return new Proxy(handlers, {
    get(target, property) {
      if (typeof property === "string" && property in target) return target[property];
      // Anything else (signInWithPassword, signUp, resetPasswordForEmail, …)
      // reports that accounts are not configured rather than throwing.
      return async () => ({ data: { user: null, session: null }, error: unavailableError() });
    },
  });
}

function unavailableStorage(): Record<string, unknown> {
  return {
    from: () => ({
      upload: async () => ({ data: null, error: unavailableError() }),
      uploadToSignedUrl: async () => ({ data: null, error: unavailableError() }),
      download: async () => ({ data: null, error: unavailableError() }),
      remove: async () => ({ data: null, error: unavailableError() }),
      list: async () => ({ data: null, error: unavailableError() }),
      createSignedUrl: async () => ({ data: null, error: unavailableError() }),
      getPublicUrl: () => ({ data: { publicUrl: "" } }),
    }),
    createBucket: async () => ({ data: null, error: unavailableError() }),
    getBucket: async () => ({ data: null, error: unavailableError() }),
    listBuckets: async () => ({ data: null, error: unavailableError() }),
  };
}

function unavailableRealtime(): Record<string, unknown> {
  const channel: Record<string, unknown> = {};
  const self = {
    on() {
      return self;
    },
    subscribe() {
      return self;
    },
    unsubscribe() {},
    send: async () => "ok",
  };
  Object.assign(channel, self);
  return {
    channel: () => channel,
    removeChannel: async () => "ok",
    removeAllChannels: async () => [],
  };
}

export function createUnavailableClient(): UnavailableSupabaseClient {
  const client = {
    auth: unavailableAuth(),
    storage: unavailableStorage(),
    from: () => unavailableQuery(),
    rpc: () => unavailableQuery(),
    ...unavailableRealtime(),
  };

  Object.defineProperty(client, "accountsConfigured", {
    value: false,
    enumerable: false,
    configurable: false,
  });

  return client as unknown as UnavailableSupabaseClient;
}

/** True when a client came from the no-accounts stand-in above. */
export function isUnavailableClient(
  client: SupabaseClient | null,
): client is UnavailableSupabaseClient {
  return (
    client !== null &&
    (client as unknown as { accountsConfigured?: unknown }).accountsConfigured === false
  );
}
