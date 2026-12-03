"use client";

import Link from "next/link";
import { useState } from "react";

import { pendingLabel, usePendingStatus } from "@/components/auth/pending";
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
import { MAILER_UNAVAILABLE, describeAuthFailure, withDeadline } from "../auth-error";

/**
 * Ask for a password-reset link.
 *
 * This page did not exist, which made a forgotten password a permanently lost
 * account: sign-up is open without email confirmation, so the only credential
 * a learner has is the one they typed. An account whose sole purpose is
 * carrying progress between devices must not be able to disappear because a
 * password was forgotten.
 *
 * Two deliberate properties:
 *
 * 1. **No account enumeration.** The same sentence is shown whether or not an
 *    address is registered. Supabase answers the same way for both, and this
 *    page must not turn the difference into a membership oracle.
 * 2. **No promise of delivery.** The project's mailer is rate-limited per
 *    project rather than per learner, and can be unconfigured entirely. The
 *    confirmation says a link *is on its way if the address has an account*
 *    and says what to do when nothing arrives, rather than asserting an email
 *    was sent.
 */

const SENT =
  "If that address has a Dao account, a reset link is on its way. It can take several minutes, and it may land in spam. Open it in this same browser — the link is tied to the browser that asked for it.";

export default function ResetRequestPage() {
  const [supabase] = useState(() => createOptionalClient());
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const status = usePendingStatus(isLoading, "reset");

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setIsLoading(true);
    setError(null);

    try {
      const { error } = await withDeadline(
        supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/auth/callback?next=/auth/reset-password/confirm`,
        }),
      );
      if (error) throw error;
      setSent(true);
    } catch (failure: unknown) {
      const classified = describeAuthFailure(failure, "reset");
      if (classified.unreachable) {
        setUnavailable(true);
      } else if (classified.mailer) {
        // The account service is up and the mailer is not. Saying "check your
        // inbox" would be a promise nobody can keep.
        setError(MAILER_UNAVAILABLE);
        setSent(true);
      } else {
        setError(classified.message);
      }
    } finally {
      setIsLoading(false);
    }
  };

  if (!supabase || unavailable) {
    return (
      <AccountsUnavailable
        title="Reset password"
        reason={unavailable ? "unreachable" : "unconfigured"}
        surface="reset"
      />
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mb-2 text-4xl font-bold text-seal">道</div>
          <p className="text-text-muted">Reset your Dao password</p>
        </div>
        <Card>
          <CardHeader>
            <h1 className="text-2xl font-semibold leading-none">Reset password</h1>
            <CardDescription>
              Enter the address on your account and we will send a link to set a new password.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {sent ? (
              <div className="flex flex-col gap-4">
                <p role="status" aria-live="polite" className="text-sm leading-relaxed text-text-muted">
                  {error ?? SENT}
                </p>
                <Button asChild variant="outline" className="w-full">
                  <Link href="/auth/login">Back to login</Link>
                </Button>
                <button
                  type="button"
                  onClick={() => {
                    setSent(false);
                    setError(null);
                  }}
                  className="text-sm text-brand underline underline-offset-4"
                >
                  Use a different address
                </button>
              </div>
            ) : (
              <form onSubmit={handleRequest}>
                <div className="flex flex-col gap-6">
                  <div className="grid gap-2">
                    <Label htmlFor="email">Email</Label>
                    <Input
                      id="email"
                      type="email"
                      placeholder="you@example.com"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                  {error && <p className="text-sm text-danger">{error}</p>}
                  <Button type="submit" className="w-full" disabled={isLoading} aria-busy={isLoading}>
                    {isLoading ? pendingLabel("reset") : "Send reset link"}
                  </Button>
                  <p role="status" aria-live="polite" className="min-h-5 text-sm leading-relaxed text-text-muted">
                    {status}
                  </p>
                </div>
              </form>
            )}
            <div className="mt-4 text-center text-sm">
              <Link href="/auth/login" className="text-brand underline underline-offset-4">
                Back to login
              </Link>
            </div>
          </CardContent>
        </Card>
        <p className="mt-4 text-center text-sm leading-relaxed text-text-muted">
          Accounts only carry progress between devices. Everything can be studied
          signed out, and{" "}
          <Link href="/plan" className="text-brand underline underline-offset-4">
            this browser keeps its own record
          </Link>
          .
        </p>
      </div>
    </main>
  );
}
