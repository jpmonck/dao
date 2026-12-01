"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createOptionalClient } from "@/lib/supabase/client";
import { AccountsUnavailable } from "../accounts-unavailable";
import { describeAuthFailure, withDeadline } from "../auth-error";
import { readPendingEmail } from "../pending-email";

/**
 * After sign-up, when email confirmation is required.
 *
 * The old page said "we've sent you a confirmation link" and offered nothing
 * else, which is false in one case (an address that was already confirmed gets
 * no email) and useless in another (the email is delayed, filtered into spam,
 * or the project's built-in mailer is rate-limited). This page says what is
 * actually true, and can ask for another email.
 *
 * It never logs the address and never puts it in the URL: the address is read
 * from this tab's sessionStorage, written by the sign-up form, and the field
 * stays editable so a direct visit still works.
 */

const REQUESTED =
  "Requested. If that address is waiting to be confirmed, another email is on its way — it can take several minutes and may land in spam. If nothing arrives within an hour, try again later.";

export default function SignUpSuccessPage() {
  const [supabase] = useState(() => createOptionalClient());
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [requested, setRequested] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mailerError, setMailerError] = useState(false);

  // sessionStorage only exists in the browser. Reading it in an effect keeps
  // the server render and the first client render identical.
  useEffect(() => {
    setEmail(readPendingEmail());
  }, []);

  const handleResend = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    setSending(true);
    setError(null);
    setMailerError(false);
    setRequested(null);

    try {
      const { error } = await withDeadline(
        supabase.auth.resend({ type: "signup", email: email.trim() }),
      );
      if (error) throw error;
      setRequested(REQUESTED);
    } catch (caught: unknown) {
      // Rate limits and dead hosts both arrive here. The classifier turns
      // "email rate limit exceeded" into a sentence, and a rejected fetch into
      // the calm one; neither reaches JSX as the provider's own words.
      const failure = describeAuthFailure(caught, "sign-up");
      setMailerError(failure.mailer);
      setError(failure.message);
    } finally {
      setSending(false);
    }
  };

  if (!supabase) {
    return (
      <AccountsUnavailable
        title="Confirm your email"
        reason="unconfigured"
        surface="sign-up"
      />
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mb-2 text-4xl font-bold text-seal">道</div>
        </div>
        <Card>
          <CardHeader>
            <h1 className="text-2xl font-semibold leading-none">Confirm your email</h1>
            <CardDescription>
              One more step before your account can carry progress between
              devices
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm leading-relaxed text-text-muted">
            <p>
              If you signed up with a new address, a confirmation email is on
              its way. It can take several minutes, and it is often filtered
              into spam, so check that folder and any filtered tabs before
              assuming it failed.
            </p>
            <p>
              If this address already had a confirmed account, no new email was
              sent —{" "}
              <Link
                href="/auth/login"
                className="text-brand underline underline-offset-4"
              >
                log in instead
              </Link>
              .
            </p>
            <p>
              You don&apos;t need to wait to keep studying: every lesson and
              drill works in this browser, and your progress here is saved
              whether or not the email arrives.
            </p>

            <form onSubmit={handleResend} className="space-y-3 border-t border-border pt-4">
              <p>
                No email after a while? Ask for another. This site&apos;s
                built-in mailer sends only a handful of messages an hour for
                everyone, so a request can be refused even if you have only
                asked once — waiting is usually better than retrying straight
                away.
              </p>
              <div className="grid gap-2">
                <Label htmlFor="resend-email">Email</Label>
                <Input
                  id="resend-email"
                  type="email"
                  placeholder="you@example.com"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </div>
              <Button
                type="submit"
                variant="outline"
                className="w-full"
                disabled={sending}
              >
                {sending ? "Requesting another email..." : "Resend confirmation email"}
              </Button>
              {requested && <p className="text-sm text-text-muted">{requested}</p>}
              {error &&
                (mailerError ? (
                  <div className="rounded-lg border border-border bg-muted p-3 text-sm leading-relaxed text-text-muted">
                    {error}
                  </div>
                ) : (
                  <p className="text-sm text-danger">{error}</p>
                ))}
            </form>

            <Link href="/auth/login" className="block">
              <Button className="w-full">Go to Login</Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
