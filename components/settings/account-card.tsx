"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Loader2, User } from "lucide-react";

import { Button } from "@/components/ui/button";
import { hasSessionCookie } from "@/lib/supabase/session-cookie";
import { supabaseConfigured } from "@/lib/supabase/configured";

/**
 * The account card states the truth in each of the three situations a learner
 * can be in, instead of promising "account management features coming soon":
 *
 *  - no account system in this build: progress is local, and the data card is
 *    the backup path;
 *  - signed out, accounts available: signing in carries progress, it does not
 *    unlock anything;
 *  - signed in: progress is copied between devices and back again.
 */
type Account =
  | { state: "loading" }
  | { state: "absent" }
  | { state: "signed-out" }
  | { state: "signed-in"; email: string | null };

export function AccountCard() {
  const [account, setAccount] = useState<Account>({ state: "loading" });

  useEffect(() => {
    let active = true;

    if (!supabaseConfigured()) {
      setAccount({ state: "absent" });
      return;
    }
    /**
     * The account library is ~66 kB of client code. This card usually shows one
     * sentence — "progress is on this device" — and it can say that without it.
     * The cookie check is the same question `main-nav` asks before importing: a
     * browser with no session token has nothing for the library to find.
     */
    if (!hasSessionCookie()) {
      setAccount({ state: "signed-out" });
      return;
    }

    import("@/lib/supabase/client")
      .then(({ createOptionalClient }) => {
        if (!active) return;
        const supabase = createOptionalClient();
        if (!supabase) {
          setAccount({ state: "absent" });
          return;
        }
        return supabase.auth
          .getSession()
          .then(({ data }) => {
            if (!active) return;
            const email = data.session?.user?.email ?? null;
            setAccount(email ? { state: "signed-in", email } : { state: "signed-out" });
          })
          .catch(() => {
            if (active) setAccount({ state: "signed-out" });
          });
      })
      // The library failed to load on a bad network. That is not evidence of a
      // build without accounts, so the card says "signed out", not "absent".
      .catch(() => {
        if (active) setAccount({ state: "signed-out" });
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 rounded-panel border border-border px-4 py-3">
        <User className="h-5 w-5 text-text-muted" aria-hidden="true" />
        {account.state === "loading" ? (
          <span className="flex items-center gap-2 text-sm text-text-muted">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Checking
          </span>
        ) : (
          <span className="text-sm text-text">
            {account.state === "absent" && "Signed out · progress is on this device"}
            {account.state === "signed-out" && "Signed out · progress is on this device"}
            {account.state === "signed-in" && `Signed in${account.email ? ` as ${account.email}` : ""}`}
          </span>
        )}
      </div>

      {account.state === "absent" ? (
        <p className="text-sm text-text-muted">
          This build has no account system, and it does not need one: every lesson
          is open, and progress lives in this browser. The download on this page
          is how you carry it to another device.
        </p>
      ) : null}

      {account.state === "signed-out" ? (
        <>
          <p className="text-sm text-text-muted">
            An account carries your progress between devices. It never unlocks
            material, and studying signed out is the same course.
          </p>
          <Button asChild variant="outline" size="sm" className="h-auto max-w-full whitespace-normal py-2 text-center">
            <Link href="/auth/login">Sign in to carry progress across devices</Link>
          </Button>
        </>
      ) : null}

      {account.state === "signed-in" ? (
        <>
          <p className="text-sm text-text-muted">
            Your progress is copied to your account after it is written here, so
            the device always holds the working copy.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button asChild variant="outline" size="sm">
              <Link href="/profile">View profile</Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link href="/dashboard">Dashboard</Link>
            </Button>
          </div>
        </>
      ) : null}
    </div>
  );
}
