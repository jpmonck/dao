"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2, LogOut, User } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
            <SignOutButton />
          </div>
          <DeleteAccount email={account.email} />
        </>
      ) : null}
    </div>
  );
}

/**
 * Signing out is a local act: the session token in this browser is dropped and
 * the server is told, but the device's progress stays exactly where it was. No
 * warning is needed because nothing is lost.
 */
function SignOutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function signOut() {
    setBusy(true);
    setProblem(null);
    try {
      const { createOptionalClient } = await import("@/lib/supabase/client");
      const supabase = createOptionalClient();
      if (!supabase) throw new Error("no client");
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      router.refresh();
    } catch {
      setProblem("The browser could not reach the account service. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w-full space-y-2">
      <Button variant="ghost" size="sm" onClick={signOut} disabled={busy}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <LogOut className="h-4 w-4" aria-hidden="true" />}
        Sign out
      </Button>
      {problem ? <p className="text-sm text-text-muted">{problem}</p> : null}
    </div>
  );
}

/**
 * Deleting the account is the one action here that cannot be undone, so it is
 * behind a disclosure and a typed confirmation. The copy separates the two
 * things a person might mean by "delete everything": the server copy goes, the
 * device copy stays, and the download on this page is how to keep a file of it.
 */
function DeleteAccount({ email }: { email: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const expected = email ?? "delete";
  const matches = typed.trim().toLowerCase() === expected.trim().toLowerCase();

  async function remove() {
    if (!matches) return;
    setBusy(true);
    setProblem(null);
    try {
      const response = await fetch("/api/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: typed.trim() }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? "The account could not be deleted. Nothing was changed.");
      }
      setDone(true);
      setOpen(false);
      // The token is dead the moment the user row is gone; clearing it locally
      // avoids every later page discovering that on its own.
      try {
        const { createOptionalClient } = await import("@/lib/supabase/client");
        await createOptionalClient()?.auth.signOut();
      } catch {
        // Already deleted. Nothing to report.
      }
      router.refresh();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "The account could not be deleted.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="rounded-panel border border-border px-4 py-3">
        <p className="text-sm text-text">
          Account deleted. Everything the server held for it is gone.
        </p>
        <p className="mt-1 text-sm text-text-muted">
          The progress in this browser is still here. Download it above if you want
          to keep a copy.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-panel border border-border px-4 py-3">
      {open ? (
        <div className="space-y-3">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm text-text">
                This deletes the account and everything the server holds for it:
                synced progress, review history, speaking records.
              </p>
              <p className="text-sm text-text-muted">
                The copy in this browser is not touched. Download it above first if
                you want to keep it.
              </p>
            </div>
          </div>
          <label className="block space-y-1">
            <span className="text-sm text-text-muted">
              Type <span className="text-text">{expected}</span> to confirm
            </span>
            <Input
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              autoComplete="off"
              spellCheck={false}
              aria-label="Type the account email to confirm deletion"
            />
          </label>
          {problem ? <p className="text-sm text-destructive">{problem}</p> : null}
          <div className="flex flex-wrap gap-3">
            <Button variant="destructive" size="sm" onClick={remove} disabled={!matches || busy}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              Delete account permanently
            </Button>
            <Button variant="ghost" size="sm" onClick={() => { setOpen(false); setTyped(""); setProblem(null); }} disabled={busy}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="ghost" size="sm" onClick={() => setOpen(true)} className="text-destructive">
          Delete account
        </Button>
      )}
    </div>
  );
}
