"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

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
import { AccountsUnavailable } from "../../accounts-unavailable";
import { describeAuthFailure, withDeadline } from "../../auth-error";

/**
 * The other half of a password reset: set the new one.
 *
 * Reaching this page means `/auth/callback` already exchanged the recovery link
 * for a real session. So the check is not "does this URL look right" but "is
 * there a session", read from the client that will perform the update — the
 * same rule the callback applies before it redirects.
 *
 * A learner who lands here without a session is not scolded. A reset link can
 * expire, be used twice, or be opened in a browser that never asked for it
 * (the recovery flow is PKCE, so the link is tied to the requesting browser).
 * The page names those possibilities and offers a fresh link, which is the only
 * action that can help.
 *
 * Setting the password also revokes every *other* session. A reset is the
 * moment an account may have been shared or compromised; leaving other devices
 * signed in would defeat the point of changing the credential.
 */

const MIN_LENGTH = 6;

export default function ResetConfirmPage() {
  const [supabase] = useState(() => createOptionalClient());
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [ready, setReady] = useState<"checking" | "signed-in" | "no-session">("checking");
  const [error, setError] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const router = useRouter();
  const status = usePendingStatus(isLoading, "reset");

  // Read the session on mount, never during render: the server has no cookies
  // to consult here and rendering "signed in" first would be a claim it cannot
  // make.
  useEffect(() => {
    let cancelled = false;
    if (!supabase) return;
    void (async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!cancelled) setReady(user ? "signed-in" : "no-session");
      } catch {
        if (!cancelled) setReady("no-session");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase]);

  const mismatch = confirmation.length > 0 && password !== confirmation;
  const tooShort = password.length > 0 && password.length < MIN_LENGTH;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    if (password.length < MIN_LENGTH || password !== confirmation) return;
    setIsLoading(true);
    setError(null);

    try {
      const { error } = await withDeadline(supabase.auth.updateUser({ password }));
      if (error) throw error;

      // Best effort, and deliberately not awaited for correctness: the password
      // has already changed, and failing to revoke another device must not turn
      // a successful reset into an error page.
      void supabase.auth.signOut({ scope: "others" }).catch(() => undefined);

      router.push("/dashboard");
    } catch (failure: unknown) {
      const classified = describeAuthFailure(failure, "reset");
      if (classified.unreachable) {
        setUnavailable(true);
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
          <p className="text-text-muted">Choose a new password</p>
        </div>
        <Card>
          <CardHeader>
            <h1 className="text-2xl font-semibold leading-none">New password</h1>
            <CardDescription>
              {ready === "signed-in"
                ? "Your reset link worked. Set the password you will use from now on."
                : "This page sets a new password after a reset link has been opened."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {ready === "checking" && (
              <p role="status" className="text-sm leading-relaxed text-text-muted">
                Checking your reset link…
              </p>
            )}

            {ready === "no-session" && (
              <div className="flex flex-col gap-4">
                <p className="text-sm leading-relaxed text-text-muted">
                  There is no open reset session in this browser, so there is nothing to
                  change yet. A reset link expires and can be used only once. If you asked
                  for it on a different device, it may also be bound to that browser — which
                  is why requesting a fresh link here is the reliable next step.
                </p>
                <Button asChild className="w-full">
                  <Link href="/auth/reset-password">Request a new link</Link>
                </Button>
                <div className="text-center text-sm">
                  <Link href="/auth/login" className="text-brand underline underline-offset-4">
                    Back to login
                  </Link>
                </div>
              </div>
            )}

            {ready === "signed-in" && (
              <form onSubmit={handleSubmit}>
                <div className="flex flex-col gap-6">
                  <div className="grid gap-2">
                    <Label htmlFor="password">New password</Label>
                    <Input
                      id="password"
                      type="password"
                      autoComplete="new-password"
                      minLength={MIN_LENGTH}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                    <p className="text-xs text-text-muted">
                      Must be at least {MIN_LENGTH} characters.
                    </p>
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="confirmation">Type it again</Label>
                    <Input
                      id="confirmation"
                      type="password"
                      autoComplete="new-password"
                      minLength={MIN_LENGTH}
                      required
                      value={confirmation}
                      onChange={(e) => setConfirmation(e.target.value)}
                    />
                    {mismatch && (
                      <p className="text-xs text-danger">The two entries do not match yet.</p>
                    )}
                  </div>
                  {error && <p className="text-sm text-danger">{error}</p>}
                  <Button
                    type="submit"
                    className="w-full"
                    disabled={isLoading || password.length < MIN_LENGTH || password !== confirmation}
                    aria-busy={isLoading}
                  >
                    {isLoading ? pendingLabel("reset") : "Set new password"}
                  </Button>
                  <p
                    role="status"
                    aria-live="polite"
                    className="min-h-5 text-sm leading-relaxed text-text-muted"
                  >
                    {status || (tooShort ? `Must be at least ${MIN_LENGTH} characters.` : "")}
                  </p>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
        {ready === "signed-in" && (
          <p className="mt-4 text-center text-sm leading-relaxed text-text-muted">
            Setting a new password signs out your other devices. Your progress is
            synced, so nothing is lost.
          </p>
        )}
      </div>
    </main>
  );
}
