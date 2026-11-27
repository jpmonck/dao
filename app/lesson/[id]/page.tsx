import { redirect } from 'next/navigation';
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MainNav } from "@/components/layout/main-nav";
import { LessonContent } from "@/components/lesson-content";

export default async function LessonPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user) {
    redirect("/auth/login");
  }

  // Fetch lesson details
  const { data: lesson } = await supabase
    .from("lessons")
    .select("*")
    .eq("id", id)
    .single();

  if (!lesson) {
    redirect("/dashboard");
  }

  // Fetch user progress for this lesson
  const { data: progress } = await supabase
    .from("user_progress")
    .select("*")
    .eq("user_id", data.user.id)
    .eq("lesson_id", id)
    .single();

  const content = lesson.content as {
    phrases: Array<{
      chinese: string;
      pinyin: string;
      english: string;
      audio_key: string;
    }>;
    context: string;
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <MainNav />
      <div className="container mx-auto max-w-4xl px-4 py-8">
        {/* Lesson Header */}
        <div className="mb-8">
          <div className="mb-4 flex items-center gap-2">
            <span className="rounded-full bg-slate-200 px-3 py-1 text-xs font-medium uppercase text-slate-700">
              {lesson.level}
            </span>
            <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-medium text-blue-700">
              {lesson.speaking_style}
            </span>
            <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-medium text-green-700">
              {lesson.lesson_type}
            </span>
            {progress?.completed && (
              <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-700">
                Completed
              </span>
            )}
          </div>
          <h1 className="mb-2 text-3xl font-bold text-slate-900">
            {lesson.title}
          </h1>
          <p className="text-slate-600">{lesson.description}</p>
          {progress && (
            <div className="mt-4 text-sm text-slate-500">
              Attempts: {progress.attempts} | Last attempt:{" "}
              {progress.last_attempt_at
                ? new Date(progress.last_attempt_at).toLocaleDateString()
                : "Never"}
            </div>
          )}
        </div>

        {/* Context */}
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Context</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-slate-700">{content.context}</p>
          </CardContent>
        </Card>

        <LessonContent 
          lessonId={lesson.id}
          phrases={content.phrases}
          isCompleted={progress?.completed || false}
        />
      </div>
    </div>
  );
}
