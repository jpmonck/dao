import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { readSupabaseConfig } from "./configured";
import { hasSessionCookie } from "./session-cookie";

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
/**
 * The dashboard is the one page whose whole subject is a person's own state, so
 * it is the one page the proxy sends to sign-in. Everything else — every unit,
 * drill, reading, exam — renders for a reader with no account.
 */
function gateAnonymous(request: NextRequest): NextResponse {
  if (!request.nextUrl.pathname.startsWith("/dashboard")) {
    return NextResponse.next({ request });
  }
  const redirectUrl = request.nextUrl.clone();
  redirectUrl.pathname = "/auth/login";
  return NextResponse.redirect(redirectUrl);
}

export async function updateSession(request: NextRequest) {
  const config = readSupabaseConfig();
  if (!config) {
    return NextResponse.next({ request });
  }
  // No session cookie means there is nothing to refresh and nobody to gate.
  // This runs before a client is constructed, so the anonymous visitor — the
  // default learner here — pays nothing for a feature they are not using.
  if (!hasSessionCookie(request.headers.get("cookie") ?? "")) {
    return gateAnonymous(request);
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

    // `getClaims` verifies the token against the project's cached JWKS, while
    // `getUser` always spends a round trip to the Auth server. This file runs on
    // every request, so that round trip was paid on every page and every API
    // call a signed-in learner made. The claims still refresh an expiring
    // session through the same cookie path.
    const { data } = await supabase.auth.getClaims();
    let signedIn = Boolean(data?.claims?.sub);

    if (!signedIn && request.nextUrl.pathname.startsWith("/dashboard")) {
      // A claims read can fail without meaning "signed out": an unreachable
      // JWKS, or a project still on a symmetric signing key. Pay for the
      // authoritative answer on the one route that redirects, and nowhere else.
      const { data: verified } = await supabase.auth.getUser();
      signedIn = Boolean(verified?.user);

      if (!signedIn) {
        const redirectUrl = request.nextUrl.clone();
        redirectUrl.pathname = "/auth/login";
        return NextResponse.redirect(redirectUrl);
      }
    }  } catch (error) {
    // A session lookup is allowed to fail: the request continues signed out,
    // and /dashboard is still gated below by its own page logic.
    console.error(
      "[supabase] Session refresh failed; continuing as a signed-out request.",
      error instanceof Error ? error.message : error,
    );
  }

  return supabaseResponse;
}
