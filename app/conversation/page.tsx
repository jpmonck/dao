import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { ConversationInterface } from "@/components/conversation-interface";
import { MainNav } from "@/components/layout/main-nav";

export default async function ConversationPage() {
  const supabase = await createClient();

  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <MainNav />
        <main className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6 sm:py-16">
          <h1 className="text-2xl font-semibold">Conversation practice</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Saved conversations need an account, so this page asks you to sign in.
            The scripted tutors below work right now, with no account and no API
            key — they keep their memory in this browser.
          </p>
          <div className="mt-5 flex flex-wrap gap-2 text-sm">
            <Link href="/tutors" className="rounded-lg bg-primary px-3 py-1.5 font-medium text-primary-foreground">
              Open scripted tutors
            </Link>
            <Link href="/auth/login?next=/conversation" className="rounded-lg border border-border px-3 py-1.5 font-medium">
              Sign in
            </Link>
            <Link href="/pronounce" className="rounded-lg border border-border px-3 py-1.5 font-medium">
              Tone studio
            </Link>
          </div>
        </main>
      </div>
    );
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", data.user.id)
    .single();

  return (
    <div className="min-h-screen bg-slate-50">
      <MainNav />
      <ConversationInterface 
        userId={data.user.id}
        userLevel={profile?.current_level || "beginner"}
      />
    </div>
  );
}
