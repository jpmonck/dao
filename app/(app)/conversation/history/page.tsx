import type { Metadata } from "next";
import { redirect } from 'next/navigation';
import { createClient } from "@/lib/supabase/server";
import { supabaseConfigured } from "@/lib/supabase/configured";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { MessageSquare, Clock } from 'lucide-react';
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: "Conversation history",
};

export default async function ConversationHistoryPage() {
  if (!supabaseConfigured()) redirect("/conversation");

  const supabase = await createClient();

  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user) {
    redirect("/auth/login");
  }

  const { data: sessions } = await supabase
    .from("conversation_sessions")
    .select("*")
    .eq("user_id", data.user.id)
    .order("created_at", { ascending: false });

  return (
    <div className={`min-h-surface bg-background ${displaySerif.variable}`}>
      <div className="container mx-auto max-w-4xl px-4 py-8">
        <h1 className="mb-6 font-display text-display text-text">
          Your Conversation History
        </h1>

        {!sessions || sessions.length === 0 ? (
          <Card>
            <CardContent className="pt-6 text-center">
              <MessageSquare className="mx-auto mb-4 h-12 w-12 text-text-muted" />
              <p className="mb-4 text-text-muted">
                No conversation sessions yet. Start practicing to see your history here!
              </p>
              <Button asChild>
                <Link href="/conversation">Start Conversation</Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {sessions.map((session) => {
              const conversationLog = session.conversation_log as Array<{
                role: string;
                content: string;
              }>;
              const messageCount = conversationLog.length;
              
              return (
                <Card key={session.id}>
                  <CardHeader>
                    <div className="flex items-start justify-between">
                      <div>
                        <CardTitle className="text-lg">
                          {session.speaking_style.charAt(0).toUpperCase() + 
                           session.speaking_style.slice(1)} Conversation
                        </CardTitle>
                        <p className="mt-1 text-sm text-text-muted">
                          {new Date(session.created_at).toLocaleDateString("en-US")} at{" "}
                          {new Date(session.created_at).toLocaleTimeString("en-US")}
                        </p>
                      </div>
                      {session.overall_score && (
                        <div className="rounded-chip bg-brand/10 px-3 py-1 text-sm font-medium text-brand">
                          Score: {session.overall_score}%
                        </div>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="mb-4 flex items-center gap-4 text-sm text-text-muted">
                      <div className="flex items-center gap-1">
                        <MessageSquare className="h-4 w-4" />
                        {messageCount} messages
                      </div>
                      {session.duration_seconds && (
                        <div className="flex items-center gap-1">
                          <Clock className="h-4 w-4" />
                          {Math.floor(session.duration_seconds / 60)}:
                          {(session.duration_seconds % 60).toString().padStart(2, "0")}
                        </div>
                      )}
                    </div>
                    
                    <div className="max-h-40 space-y-2 overflow-y-auto rounded-chip bg-background p-3">
                      {conversationLog.slice(0, 3).map((msg, idx) => (
                        <div key={idx} className="text-sm">
                          <span className="font-medium text-text">
                            {msg.role === "user" ? "You" : "AI"}:
                          </span>{" "}
                          <span className="text-text-muted">{msg.content}</span>
                        </div>
                      ))}
                      {messageCount > 3 && (
                        <p className="text-xs text-text-muted">
                          ... and {messageCount - 3} more messages
                        </p>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
