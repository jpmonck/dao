"use client";

import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FeedbackFlag } from "@/components/feedback/FeedbackFlag";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from 'next/navigation';
import { createClient } from "@/lib/supabase/client";

interface Phrase {
  chinese: string;
  pinyin: string;
  english: string;
  audio_key: string;
}

interface LessonContentProps {
  lessonId: string;
  phrases: Phrase[];
  isCompleted: boolean;
  /** Anonymous readers get the whole lesson; only saving needs an account. */
  signedIn?: boolean;
}

export function LessonContent({ lessonId, phrases, isCompleted, signedIn = true }: LessonContentProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [completed, setCompleted] = useState(isCompleted);
  const router = useRouter();

  const handleCompleteLesson = async () => {
    setIsLoading(true);
    setError(null);

    try {
      const supabase = createClient();
      
      // Get current user
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        throw new Error("Not authenticated");
      }

      // Update or create progress record
      const { error: upsertError } = await supabase
        .from("user_progress")
        .upsert({
          user_id: user.id,
          lesson_id: lessonId,
          completed: true,
          attempts: completed ? undefined : 1, // Only increment on first completion
          last_attempt_at: new Date().toISOString(),
          completed_at: new Date().toISOString(),
        }, {
          onConflict: 'user_id,lesson_id',
        });

      if (upsertError) throw upsertError;

      // Update user profile stats
      if (!completed) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("total_lessons_completed")
          .eq("id", user.id)
          .single();

        const { error: profileError } = await supabase
          .from("profiles")
          .update({
            total_lessons_completed: (profile?.total_lessons_completed || 0) + 1,
            last_activity_date: new Date().toISOString(),
          })
          .eq("id", user.id);

        if (profileError) throw profileError;
      }

      setCompleted(true);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to complete lesson");
    } finally {
      setIsLoading(false);
    }
  };

  const handlePracticeAgain = async () => {
    setIsLoading(true);
    setError(null);

    try {
      const supabase = createClient();
      
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");

      // Increment attempts
      const { data: currentProgress } = await supabase
        .from("user_progress")
        .select("attempts")
        .eq("user_id", user.id)
        .eq("lesson_id", lessonId)
        .single();

      const { error: updateError } = await supabase
        .from("user_progress")
        .update({
          attempts: (currentProgress?.attempts || 0) + 1,
          last_attempt_at: new Date().toISOString(),
        })
        .eq("user_id", user.id)
        .eq("lesson_id", lessonId);

      if (updateError) throw updateError;

      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update progress");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      {/* Phrases */}
      <div className="mb-8 space-y-4">
        <h2 className="text-2xl font-bold text-text">Phrases</h2>
        {phrases.map((phrase, index) => (
          <Card key={index}>
            <CardContent className="pt-6">
              <div className="mb-4">
                <div className="mb-2 text-3xl font-bold text-text">
                  {phrase.chinese}
                </div>
                <div className="mb-1 text-lg text-text-muted">
                  {phrase.pinyin}
                </div>
                <div className="text-text">{phrase.english}</div>
                <FeedbackFlag
                  className="mt-1"
                  surface="lesson"
                  surfaceDetail="legacy lesson · phrase"
                  lessonId={lessonId}
                  exerciseId={`${lessonId}.${index}`}
                  prompt={`${phrase.chinese}\n${phrase.pinyin}\n${phrase.english}`}
                  answer=""
                  expected={phrase.english}
                  label="Flag this phrase"
                />
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled>
                  Play Audio (Coming Soon)
                </Button>
                <Button variant="outline" size="sm" disabled>
                  Practice Speaking (Coming Soon)
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Error Display */}
      {error && (
        <div className="mb-4 rounded-chip bg-danger/10 p-4 text-sm text-danger">
          {error}
        </div>
      )}

      {/* Actions */}
      <div className="flex gap-4">
        {signedIn ? (
          <>
            <Button
              variant="outline"
              className="flex-1"
              onClick={handlePracticeAgain}
              disabled={isLoading}
            >
              {isLoading ? "Updating..." : "Practice Again"}
            </Button>
            <Button
              className="flex-1"
              onClick={handleCompleteLesson}
              disabled={isLoading || completed}
            >
              {completed ? "Completed" : isLoading ? "Completing..." : "Complete Lesson"}
            </Button>
          </>
        ) : (
          <div className="w-full rounded-chip border border-border bg-surface p-4 text-sm text-text-muted">
            Reading is open to everyone. Saving attempts needs an account so the
            record can follow you.{" "}
            <Link
              href="/auth/login"
              className="font-medium text-brand underline underline-offset-4"
            >
              Sign in to save progress
            </Link>
            .
          </div>
        )}
      </div>
    </>
  );
}
