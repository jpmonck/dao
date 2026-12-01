import Link from "next/link";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { supabaseConfigured } from "@/lib/supabase/configured";
import { AccountsUnavailable } from "../../accounts-unavailable";

/**
 * Where a confirmation link lands when it did not sign anyone in.
 *
 * The provider's own query string is not rendered here. An expired link, a
 * link that was already opened, and an `access_denied` all reach this page as
 * a reason code, and the copy says what is true about link expiry without
 * pretending to know which of those happened. A dead account service gets the
 * same calm panel the sign-in pages use.
 */

type Reason = "missing" | "link" | "unavailable";

function parseReason(value: string | string[] | undefined): Reason {
  if (value === "missing" || value === "unavailable") return value;
  return "link";
}

export default async function CallbackFailedPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string | string[] }>;
}) {
  const { reason: raw } = await searchParams;
  const reason = parseReason(raw);

  if (reason === "unavailable") {
    return (
      <AccountsUnavailable
        title="Confirming your account"
        reason={supabaseConfigured() ? "unreachable" : "unconfigured"}
        surface="sign-up"
      />
    );
  }

  const missing = reason === "missing";

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mb-2 text-4xl font-bold text-seal">道</div>
          <p className="text-text-muted">An account is optional here</p>
        </div>
        <Card>
          <CardHeader>
            <h1 className="text-2xl font-semibold leading-none">
              {missing ? "This link is incomplete" : "This confirmation link didn’t work"}
            </h1>
            <CardDescription>
              {missing
                ? "The address that opened this page has no confirmation code in it"
                : "It may have expired, already been used, or belong to a different address"}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm leading-relaxed text-text-muted">
            {missing ? (
              <p>
                If you copied the link by hand, copy the whole line — the part
                after the question mark is the confirmation code. Otherwise, the
                sign-up screen can send a fresh email.
              </p>
            ) : (
              <>
                <p>
                  Confirmation links expire, and each one works only once.
                  Opening the same link twice uses it up.
                </p>
                <p>
                  The sign-up screen can send another confirmation email. If you
                  already confirmed this address before, log in instead — no new
                  link is needed.
                </p>
              </>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              <Link href="/auth/login">
                <Button size="sm">Log in</Button>
              </Link>
              <Link href="/auth/sign-up">
                <Button size="sm" variant="outline">
                  Send a new confirmation email
                </Button>
              </Link>
            </div>
            <p>
              Everything else works without an account.{" "}
              <Link
                href="/today"
                className="text-brand underline underline-offset-4"
              >
                Continue learning
              </Link>
              .
            </p>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
