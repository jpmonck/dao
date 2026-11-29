import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

import { readSupabaseConfig } from "./configured";
import { createUnavailableClient } from "./unavailable";

/**
 * The browser client — or `null` when this deployment has no account system.
 *
 * Supabase is optional by design. It carries progress between devices; it never
 * unlocks a lesson. So a missing (or malformed, or half-configured) pair of
 * `NEXT_PUBLIC_SUPABASE_*` variables is a supported configuration, and this
 * function says so with `null` instead of handing `undefined` to
 * `createBrowserClient`, which throws. `MainNav` lives in the root layout, so
 * that throw used to take down every page in the product — including the free
 * lessons that must render for anonymous readers.
 *
 * Consumers that want to render a signed-out state call this and branch on
 * `null`. Consumers written before accounts were optional call `createClient`
 * below, which answers with a disabled stand-in instead of throwing.
 */
export function createOptionalClient(): SupabaseClient | null {
  const config = readSupabaseConfig();
  if (!config) return null;

  try {
    return createBrowserClient(config.url, config.anonKey);
  } catch (error) {
    // A malformed pair of variables must not be a crash either. Say why once in
    // the console, then behave exactly like "no account system installed".
    console.error(
      "[supabase] Could not create the browser client; continuing signed out.",
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}

/**
 * Compatibility shape for call sites that need a client object.
 *
 * When accounts are configured this is the real browser client (nothing about
 * the signed-in experience changes). When they are not, it is the disabled
 * stand-in from `./unavailable`: session reads resolve to "signed out" and
 * queries resolve to empty results, so an older component degrades instead of
 * crashing on `null.auth`.
 *
 * Prefer `createOptionalClient()` in new code — it is the honest answer, and
 * lets the UI say "progress is saved on this device" rather than pretending a
 * query failed.
 */
export function createClient(): SupabaseClient {
  return createOptionalClient() ?? createUnavailableClient();
}
