import { redirect } from 'next/navigation';
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import Link from "next/link";
import { BookOpen, MessageSquare, Award, TrendingUp } from 'lucide-react';
import { LogoutButton } from "@/components/logout-button";

export default async function DashboardPage() {
  const supabase = await createClient();

  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user) {
    redirect("/auth/login");
  }

  // Fetch user profile
  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", data.user.id)
    .single();

  // Fetch available lessons
  const { data: lessons } = await supabase
    .from("lessons")
    .select("*")
    .order("order_index");

  const { data: progressData } = await supabase
    .from("user_progress")
    .select("lesson_id, completed")
    .eq("user_id", data.user.id);

  const progressMap = new Map(
    progressData?.map((p) => [p.lesson_id, p.completed]) || []
  );

  const { count: sessionCount } = await supabase
    .from("conversation_sessions")
    .select("*", { count: "exact", head: true })
    .eq("user_id", data.user.id);

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Navigation */}
      <nav className="border-b bg-white">
        <div className="container mx-auto flex h-16 items-center justify-between px-4">
          <div className="flex items-center gap-2">
            <div className="text-2xl font-bold text-slate-900">道</div>
            <div className="text-sm text-slate-600">Dashboard</div>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-sm text-slate-600">
              {profile?.display_name || "Learner"}
            </span>
            <LogoutButton />
          </div>
        </div>
      </nav>

      <div className="container mx-auto px-4 py-8">
        {/* Stats Overview */}
        <div className="mb-8 grid gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">
                Lessons Completed
              </CardTitle>
              <BookOpen className="h-4 w-4 text-slate-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {profile?.total_lessons_completed || 0}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">
                Current Streak
              </CardTitle>
              <TrendingUp className="h-4 w-4 text-slate-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {profile?.streak_days || 0} days
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Level</CardTitle>
              <Award className="h-4 w-4 text-slate-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold capitalize">
                {profile?.current_level || "beginner"}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">
                Practice Sessions
              </CardTitle>
              <MessageSquare className="h-4 w-4 text-slate-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{sessionCount || 0}</div>
            </CardContent>
          </Card>
        </div>

        {/* Available Lessons */}
        <div className="mb-8">
          <h2 className="mb-4 text-2xl font-bold text-slate-900">
            Available Lessons
          </h2>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {lessons?.map((lesson) => {
              const isCompleted = progressMap.get(lesson.id) || false;
              return (
                <Card key={lesson.id} className="hover:shadow-md transition-shadow">
                  <CardHeader>
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-medium uppercase text-slate-500">
                        {lesson.level}
                      </span>
                      <div className="flex gap-2">
                        <span className="rounded-full bg-blue-100 px-2 py-1 text-xs text-blue-700">
                          {lesson.speaking_style}
                        </span>
                        {isCompleted && (
                          <span className="rounded-full bg-emerald-100 px-2 py-1 text-xs text-emerald-700">
                            ✓
                          </span>
                        )}
                      </div>
                    </div>
                    <CardTitle className="text-lg">{lesson.title}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="mb-4 text-sm text-slate-600">
                      {lesson.description}
                    </p>
                    <Link href={`/lesson/${lesson.id}`}>
                      <Button className="w-full" variant={isCompleted ? "outline" : "default"}>
                        {isCompleted ? "Review Lesson" : "Start Lesson"}
                      </Button>
                    </Link>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Practice Conversation</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="mb-4 text-sm text-slate-600">
                Have a voice conversation with an AI tutor and get instant
                feedback on your pronunciation and tone.
              </p>
              <Link href="/conversation">
                <Button className="w-full">Start Conversation</Button>
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Review Progress</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="mb-4 text-sm text-slate-600">
                See your past conversation sessions and track your improvement
                over time.
              </p>
              <Link href="/conversation/history">
                <Button variant="outline" className="w-full">
                  View History
                </Button>
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
