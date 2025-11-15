import { redirect } from 'next/navigation';
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { ArrowLeft, MessageSquare, Clock } from 'lucide-react';

export default async function ConversationHistoryPage() {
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
    <div className="min-h-screen bg-slate-50">
      <nav className="border-b bg-white">
        <div className="container mx-auto flex h-16 items-center justify-between px-4">
          <Link
            href="/dashboard"
            className="flex items-center gap-2 text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Dashboard
          </Link>
          <div className="flex items-center gap-2">
            <div className="text-2xl font-bold text-slate-900">道</div>
            <div className="text-sm text-slate-600">Conversation History</div>
          </div>
        </div>
      </nav>

      <div className="container mx-auto max-w-4xl px-4 py-8">
        <h1 className="mb-6 text-3xl font-bold text-slate-900">
          Your Conversation History
        </h1>

        {!sessions || sessions.length === 0 ? (
          <Card>
            <CardContent className="pt-6 text-center">
              <MessageSquare className="mx-auto mb-4 h-12 w-12 text-slate-400" />
              <p className="mb-4 text-slate-600">
                No conversation sessions yet. Start practicing to see your history here!
              </p>
              <Link href="/conversation">
                <Button>Start Conversation</Button>
              </Link>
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
                        <p className="mt-1 text-sm text-slate-500">
                          {new Date(session.created_at).toLocaleDateString()} at{" "}
                          {new Date(session.created_at).toLocaleTimeString()}
                        </p>
                      </div>
                      {session.overall_score && (
                        <div className="rounded-lg bg-blue-100 px-3 py-1 text-sm font-medium text-blue-700">
                          Score: {session.overall_score}%
                        </div>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="mb-4 flex items-center gap-4 text-sm text-slate-600">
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
                    
                    <div className="max-h-40 space-y-2 overflow-y-auto rounded-lg bg-slate-50 p-3">
                      {conversationLog.slice(0, 3).map((msg, idx) => (
                        <div key={idx} className="text-sm">
                          <span className="font-medium text-slate-700">
                            {msg.role === "user" ? "You" : "AI"}:
                          </span>{" "}
                          <span className="text-slate-600">{msg.content}</span>
                        </div>
                      ))}
                      {messageCount > 3 && (
                        <p className="text-xs text-slate-500">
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
