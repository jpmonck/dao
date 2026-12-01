"use client";

import { createOptionalClient } from "@/lib/supabase/client";
import { pendingLabel, usePendingStatus } from "@/components/auth/pending";
import { AccountsUnavailable } from "../accounts-unavailable";
import {
  describeAuthFailure,
  withDeadline,
} from "../auth-error";
import { rememberPendingEmail } from "../pending-email";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import Link from "next/link";
import { useRouter } from 'next/navigation';
import { useState } from "react";

export default function SignUpPage() {
  const [supabase] = useState(() => createOptionalClient());
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [mailerError, setMailerError] = useState(false);
  const [existingAccount, setExistingAccount] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const router = useRouter();
  const status = usePendingStatus(isLoading, "sign-up");

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setIsLoading(true);
    setError(null);
    setMailerError(false);
    setExistingAccount(false);

    try {
      const { data, error } = await withDeadline(
        supabase.auth.signUp({
          email,
          password,
          options: {
            /*
             * The email link must land on the callback, not on /dashboard.
             * With the PKCE flow the link carries `?code=…` and a verifier
             * lives in this browser; landing on /dashboard would leave that
             * code unexchanged and the learner signed out after a valid click.
             */
            emailRedirectTo: `${window.location.origin}/auth/callback`,
            data: {
              display_name: displayName,
            },
          },
        }),
      );
      if (error) throw error;

      // Confirmation disabled (or a project that signs in immediately): there
      // is no email to wait for, so do not ask them to check one.
      if (data.session) {
        router.push("/dashboard");
        return;
      }

      /*
       * With confirmations on, Supabase answers identically for a new address
       * and an unconfirmed one so that this form cannot be used to discover who
       * has an account. It does distinguish one case: an address whose account
       * is already confirmed comes back with an empty `identities` array and
       * no email is sent. "Check your email" would be false there.
       */
      if (Array.isArray(data.user?.identities) && data.user.identities.length === 0) {
        setExistingAccount(true);
        return;
      }

      // Only the address, only in this tab, so the success screen can offer a
      // resend without putting it in the URL.
      rememberPendingEmail(email);

      router.push("/auth/sign-up-success");
    } catch (error: unknown) {
      const failure = describeAuthFailure(error, "sign-up");
      if (failure.unreachable) {
        setUnavailable(true);
      } else {
        // A broken mailer is not a red field error: the account service is up
        // and the learner can keep studying. Say so in the calm notice style.
        setMailerError(failure.mailer);
        setError(failure.message);
      }
    } finally {
      setIsLoading(false);
    }
  };

  if (!supabase || unavailable) {
    return (
      <AccountsUnavailable
        title="Create Account"
        reason={unavailable ? "unreachable" : "unconfigured"}
        surface="sign-up"
      />
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mb-2 text-4xl font-bold text-seal">道</div>
          <p className="text-text-muted">Start your Mandarin journey</p>
        </div>
        <Card>
          <CardHeader>
            <h1 className="text-2xl font-semibold leading-none">Create Account</h1>
            <CardDescription>Carry your progress between devices</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSignUp}>
              <div className="flex flex-col gap-6">
                <div className="grid gap-2">
                  <Label htmlFor="displayName">Display Name</Label>
                  <Input
                    id="displayName"
                    type="text"
                    placeholder="Your name"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="you@example.com"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="password">Password</Label>
                  <Input
                    id="password"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <p className="text-xs text-text-muted">
                    Must be at least 6 characters
                  </p>
                </div>
                {existingAccount && (
                  <div className="rounded-lg border border-border bg-muted p-3 text-sm leading-relaxed text-text-muted">
                    An account already exists for this email and is already
                    confirmed, so no confirmation email was sent.{" "}
                    <Link
                      href="/auth/login"
                      className="text-brand underline underline-offset-4"
                    >
                      Log in instead
                    </Link>
                    .
                  </div>
                )}
                {error &&
                  (mailerError ? (
                    <div className="rounded-lg border border-border bg-muted p-3 text-sm leading-relaxed text-text-muted">
                      {error}
                    </div>
                  ) : (
                    <p className="text-sm text-danger">{error}</p>
                  ))}
                {/*
                  Disabled + `aria-busy` while in flight, with a polite live
                  region so the label change is announced instead of silently
                  swapped. The live region only adds the "waking up" line after
                  a few seconds (components/auth/pending.ts), so a normal
                  sub-second request never reads as slow.
                */}
                <Button
                  type="submit"
                  className="w-full"
                  disabled={isLoading}
                  aria-busy={isLoading}
                >
                  {isLoading ? pendingLabel("sign-up") : "Sign Up"}
                </Button>
                <p
                  role="status"
                  aria-live="polite"
                  className="min-h-5 text-sm leading-relaxed text-text-muted"
                >
                  {status}
                </p>
              </div>
              <div className="mt-4 text-center text-sm">
                Already have an account?{" "}
                <Link
                  href="/auth/login"
                  className="text-brand underline underline-offset-4"
                >
                  Login
                </Link>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
