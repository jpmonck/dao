import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { readSupabaseConfig } from "./configured";

/**
 * Refreshes the Supabase session cookie and gates the dashboard.
 *
 * If Supabase is not configured (local clone, content-only work, CI preview),
 * this passes the request through untouched instead of throwing on every
 * request. "Not configured" is the same validated answer the client factories
 * use — a placeholder URL counts as absent, so a half-filled `.env` cannot turn
 * every route into a 500 either. Routes that genuinely need auth handle the
 * missing config themselves.
 */
export async function updateSession(request: NextRequest) {
  const config = readSupabaseConfig();
  if (!config) {
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({
    request,
  });

  try {
    const supabase = createServerClient(config.url, config.anonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    });

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (
      !user &&
      !request.nextUrl.pathname.startsWith("/auth") &&
      request.nextUrl.pathname.startsWith("/dashboard")
    ) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = "/auth/login";
      return NextResponse.redirect(redirectUrl);
    }
  } catch (error) {
    // A session lookup is allowed to fail: the request continues signed out,
    // and /dashboard is still gated below by its own page logic.
    console.error(
      "[supabase] Session refresh failed; continuing as a signed-out request.",
      error instanceof Error ? error.message : error,
    );
  }

  return supabaseResponse;
}
