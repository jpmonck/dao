import { notFound } from "next/navigation";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MainNav } from "@/components/layout/main-nav";
import { LessonContent } from "@/components/lesson-content";
import { supabaseConfigured } from "@/lib/supabase/configured";
import { createClient } from "@/lib/supabase/server";

/**
 * A lesson is readable by anyone.
 *
 * Dao is free forever: there is no subscription, no trial, and no paywall, so
 * this page never redirects a reader to a login screen. An account adds one
 * thing — your attempts and completions follow you to another device — and the
 * page says exactly that instead of pretending the content is locked.
 */
export default async function LessonPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  // This legacy table ships with the optional account system. Without it the
  // spine lessons at /hsk/unit/[unitId] are the real ones.
  if (!supabaseConfigured()) notFound();

  const supabase = await createClient();

  // Both reads are independent, so an anonymous reader pays one round-trip, not
  // two. The lesson body is public; only the session lookup is per-person, and
  // a failed or slow session lookup must not stop someone reading.
  const [user, lessonResult] = await Promise.all([
    supabase.auth
      .getUser()
      .then(({ data }) => data?.user ?? null)
      .catch(() => null),
    supabase.from("lessons").select("*").eq("id", id).maybeSingle(),
  ]);

  const lesson = lessonResult.data;
  if (!lesson) notFound();

  // Progress is per person, so it is only read when someone is signed in.
  const { data: progress } = user
    ? await supabase
        .from("user_progress")
        .select("*")
        .eq("user_id", user.id)
        .eq("lesson_id", id)
        .maybeSingle()
    : { data: null };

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
          {!user && (
            <p className="mt-4 text-sm text-slate-500">
              You can read and practise this lesson without an account; the whole
              course is free.{" "}
              <Link href="/auth/login" className="font-medium text-blue-700 underline underline-offset-4">
                Sign in
              </Link>{" "}
              only if you want your attempts and completions to follow you to
              another device.
            </p>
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
          signedIn={Boolean(user)}
        />
      </div>
    </div>
  );
}
