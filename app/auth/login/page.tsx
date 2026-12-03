"use client";

import { createOptionalClient } from "@/lib/supabase/client";
import { pendingLabel, usePendingStatus } from "@/components/auth/pending";
import { AccountsUnavailable } from "../accounts-unavailable";
import {
  describeAuthFailure,
  withDeadline,
} from "../auth-error";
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

export default function LoginPage() {
  const [supabase] = useState(() => createOptionalClient());
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const router = useRouter();
  const status = usePendingStatus(isLoading, "login");

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setIsLoading(true);
    setError(null);

    try {
      const { error } = await withDeadline(
        supabase.auth.signInWithPassword({
          email,
          password,
        }),
      );
      if (error) throw error;
      router.push("/dashboard");
    } catch (error: unknown) {
      const failure = describeAuthFailure(error, "login");
      if (failure.unreachable) {
        setUnavailable(true);
      } else {
        setError(failure.message);
      }
    } finally {
      setIsLoading(false);
    }
  };

  if (!supabase || unavailable) {
    return (
      <AccountsUnavailable
        title="Login"
        reason={unavailable ? "unreachable" : "unconfigured"}
        surface="login"
      />
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mb-2 text-4xl font-bold text-seal">道</div>
          <p className="text-text-muted">Welcome back to Dao</p>
        </div>
        <Card>
          <CardHeader>
            <h1 className="text-2xl font-semibold leading-none">Login</h1>
            <CardDescription>
              Enter your credentials to continue learning
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleLogin}>
              <div className="flex flex-col gap-6">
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
                  <div className="flex items-center justify-between">
                    <Label htmlFor="password">Password</Label>
                    {/*
                      A forgotten password used to mean a permanently lost
                      account: there was no reset flow anywhere in the app. The
                      link sits with the field it belongs to rather than at the
                      foot of the card, where a learner hunting for it would not
                      look.
                    */}
                    <Link
                      href="/auth/reset-password"
                      className="text-xs text-brand underline underline-offset-4"
                    >
                      Forgot password?
                    </Link>
                  </div>
                  <Input
                    id="password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
                {error && <p className="text-sm text-danger">{error}</p>}
                {/*
                  The button changes label and is disabled while the request is
                  in flight; `aria-busy` tells assistive tech the control is
                  working rather than inert. The live region below is what
                  announces the change, since a silently swapped label is not
                  read out.
                */}
                <Button
                  type="submit"
                  className="w-full"
                  disabled={isLoading}
                  aria-busy={isLoading}
                >
                  {isLoading ? pendingLabel("login") : "Login"}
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
                Don't have an account?{" "}
                <Link
                  href="/auth/sign-up"
                  className="text-brand underline underline-offset-4"
                >
                  Sign up
                </Link>
              </div>
            </form>
          </CardContent>
        </Card>
        <p className="mt-4 text-center text-sm leading-relaxed text-text-muted">
          Or{" "}
          <Link href="/plan" className="text-brand underline underline-offset-4">
            continue without an account
          </Link>
          . The drills and daily plan keep their evidence in this browser.
        </p>
      </div>
    </main>
  );
}