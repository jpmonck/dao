import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";

import { readSupabaseConfig } from "./configured";
import { createUnavailableClient } from "./unavailable";

/**
 * The request-scoped server client — or `null` when accounts are not installed.
 *
 * Same rule as the browser side (`./client`): an absent auth provider is a
 * normal state. Route handlers and pages can ask `supabaseConfigured()` or this
 * function and render the anonymous product instead of catching a throw.
 */
export async function createOptionalClient(): Promise<SupabaseClient | null> {
  const config = readSupabaseConfig();
  if (!config) return null;

  // `cookies()` stays outside the try on purpose. During `next build` it throws
  // a "dynamic server usage" signal so a per-user page is never prerendered as
  // signed-out HTML; swallowing that here would bake the wrong page.
  const cookieStore = await cookies();

  try {
    return createServerClient(config.url, config.anonKey, {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // The "setAll" method was called from a Server Component.
            // This can be ignored if there is middleware refreshing
            // user sessions.
          }
        },
      },
    });
  } catch (error) {
    // A malformed pair of variables cannot produce a client. Treat it exactly
    // like "no account system installed" rather than a broken request.
    console.error(
      "[supabase] Could not create the server client; continuing signed out.",
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}

/**
 * Compatibility shape for call sites that need a client object.
 *
 * With credentials present this is the real server client. Without them it is
 * the disabled stand-in: `auth.getUser()` reports nobody signed in and queries
 * resolve empty, so handlers answer `401`/anonymous content instead of throwing
 * a 500. `lib/content/db.ts` and the older API routes rely on this shape.
 *
 * Prefer `createOptionalClient()` when the caller wants to branch on "accounts
 * installed at all".
 */
export async function createClient(): Promise<SupabaseClient> {
  return (await createOptionalClient()) ?? createUnavailableClient();
}
