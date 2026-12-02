import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { supabaseConfigured } from "@/lib/supabase/configured";
import { ConversationInterface } from "@/components/conversation-interface";

export const metadata: Metadata = {
  title: "Conversation",
};

/**
 * Saved conversations need someone to belong to, so this page needs an account.
 * What it must never do is pretend the practice does: the scripted tutors run
 * entirely in the browser with no account, no API key, and no server, and the
 * signed-out view says so instead of showing a wall.
 */
function SignedOut() {
  return (
    <div className="min-h-surface bg-background text-foreground">
      <div className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6 sm:py-16">
        <h1 className="text-2xl font-semibold">Conversation practice</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Saved conversations need an account, so this page asks you to sign in.
          The scripted tutors below work right now, with no account and no API
          key — they keep their memory in this browser.
        </p>
        <div className="mt-5 flex flex-wrap gap-2 text-sm">
          <Link href="/tutors" className="rounded-chip bg-primary px-3 py-1.5 font-medium text-primary-foreground">
            Open scripted tutors
          </Link>
          <Link href="/speaking" className="rounded-chip border border-border px-3 py-1.5 font-medium">
            Speaking loop · answer unseen lines
          </Link>
          {supabaseConfigured() ? (
            <Link href="/auth/login?next=/conversation" className="rounded-chip border border-border px-3 py-1.5 font-medium">
              Sign in
            </Link>
          ) : null}
          <Link href="/pronounce" className="rounded-chip border border-border px-3 py-1.5 font-medium">
            Tone studio
          </Link>
        </div>
      </div>
    </div>
  );
}

export default async function ConversationPage() {
  if (!supabaseConfigured()) return <SignedOut />;

  const supabase = await createClient();

  // A failed session lookup means "signed out", not "broken page": practice
  // must not depend on the account service being up.
  const user = await supabase.auth
    .getUser()
    .then(({ data }) => data?.user ?? null)
    .catch(() => null);

  if (!user) return <SignedOut />;

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  return (
    <div className="min-h-surface bg-background">
      <ConversationInterface
        userId={user.id}
        userLevel={profile?.current_level || "beginner"}
        tutorConfigured={Boolean(process.env.DEEPSEEK_API_KEY)}
      />
    </div>
  );
}
