import { redirect } from 'next/navigation';
import { createClient } from "@/lib/supabase/server";
import { ConversationInterface } from "@/components/conversation-interface";
import { MainNav } from "@/components/layout/main-nav";

export default async function ConversationPage() {
  const supabase = await createClient();

  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user) {
    redirect("/auth/login");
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
