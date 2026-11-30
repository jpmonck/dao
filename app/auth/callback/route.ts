import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";

import { createOptionalClient } from "@/lib/supabase/server";
import { isUnreachableError } from "../auth-error";
import { safeNextPath } from "./next-path";

/**
 * The end of an email confirmation link.
 *
 * Sign-up sends `emailRedirectTo` here, so this is the page the learner lands
 * on after clicking the link in their inbox. It has to turn whatever Supabase
 * put in the query string into a real session, because a `?code=…` that nobody
 * exchanges leaves the learner on a signed-out dashboard after a perfectly
 * valid click.
 *
 * Three shapes arrive in practice:
 *
 *  - `?code=…` — the PKCE flow. The browser stored a verifier at sign-up; the
 *    server client reads the same cookies, exchanges the code, and writes the
 *    session cookies back on the redirect.
 *  - `?token_hash=…&type=…` — the email-template flow (`{{ .TokenHash }}`),
 *    used when a project does not use PKCE. `verifyOtp` consumes it.
 *  - `?error=…&error_description=…` — the provider declined (an expired or
 *    already-used link). The description is not shown: it is the provider's
 *    words, and the panel says something true instead.
 *
 * Every failure redirects to `/auth/callback/failed` with a reason the page can
 * render calmly. Nothing here logs an email address, and nothing trusts a
 * `next` that is not a same-origin path (`./next-path`).
 */

const FAILED_PATH = "/auth/callback/failed";

const EMAIL_OTP_TYPES: ReadonlySet<string> = new Set<EmailOtpType>([
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
]);

type FailureReason = "missing" | "link" | "unavailable";

function failed(request: NextRequest, reason: FailureReason): NextResponse {
  const url = request.nextUrl.clone();
  url.pathname = FAILED_PATH;
  url.search = `?reason=${reason}`;
  url.hash = "";
  return NextResponse.redirect(url);
}

function destination(request: NextRequest, next: string): NextResponse {
  const url = request.nextUrl.clone();
  const target = new URL(next, url.origin);
  url.pathname = target.pathname;
  url.search = target.search;
  url.hash = target.hash;
  return NextResponse.redirect(url);
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const params = request.nextUrl.searchParams;

  // The provider answers with its own error before any code exists. Do not
  // pass `error_description` through: it is a transport sentence, not copy.
  if (params.has("error") || params.has("error_code")) {
    return failed(request, "link");
  }

  const code = params.get("code");
  const tokenHash = params.get("token_hash");
  const type = params.get("type");
  const next = safeNextPath(params.get("next"));

  if (!code && !tokenHash) {
    // A direct visit, or a link that lost its parameters in transit.
    return failed(request, "missing");
  }
  if (!code && (!tokenHash || !type || !EMAIL_OTP_TYPES.has(type))) {
    // A token hash with no usable type cannot be verified.
    return failed(request, "link");
  }

  const supabase = await createOptionalClient();
  if (!supabase) return failed(request, "unavailable");

  try {
    if (code) {
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);
      if (error || !data.session) return failed(request, "link");
    } else {
      const { data, error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash as string,
        type: type as EmailOtpType,
      });
      if (error || !data.session) return failed(request, "link");
    }

    /*
     * The exchange's own return value is the provider's word that a session
     * exists. Read it back through the client that will carry it before
     * redirecting, so a session that did not persist is never reported as
     * signed in — and so the learner is not sent to /dashboard signed out.
     */
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();
    if (userError) {
      return failed(request, isUnreachableError(userError) ? "unavailable" : "link");
    }
    if (!user) return failed(request, "link");

    return destination(request, next);
  } catch (error) {
    // A rejected fetch means the project did not answer at all; anything else
    // is the provider rejecting this particular link.
    return failed(request, isUnreachableError(error) ? "unavailable" : "link");
  }
}
