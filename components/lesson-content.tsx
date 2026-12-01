"use client";

import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FeedbackFlag } from "@/components/feedback/FeedbackFlag";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from 'next/navigation';
import {
  markLessonAttempt,
  markLessonComplete,
  readLocalLesson,
} from "@/lib/lessons/local-progress";
import {
  LESSON_ATTEMPT_NOT_SAVED,
  LESSON_NOT_SAVED,
  describeFailure,
} from "@/lib/net/transport";

/** Shown after a browser-only save so the learner knows exactly where it lives. */
const SAVED_IN_BROWSER =
  "Saved in this browser. It survives a reload here; sign in to carry it across devices.";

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

/**
 * The account client, fetched only when an account write is about to happen.
 *
 * This module is on every lesson page, and the lesson is readable without an
 * account. A static import put the whole account library (~250 kB) into the
 * first-load bundle of a page whose anonymous reader never calls it. Both call
 * sites are already behind `signedIn`, so the cost is one dynamic import on the
 * save path, not on the read path.
 */
async function accountClient() {
  const { createOptionalClient } = await import("@/lib/supabase/client");
  return createOptionalClient();
}

export function LessonContent({ lessonId, phrases, isCompleted, signedIn = true }: LessonContentProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [completed, setCompleted] = useState(isCompleted);
  const [synced, setSynced] = useState(isCompleted);
  const router = useRouter();

  // A completion that only reached this browser must survive a reload. Reading
  // it in an effect keeps the server's markup and the first client render in
  // agreement; the account copy is still tracked separately by `synced`.
  useEffect(() => {
    if (readLocalLesson(lessonId)?.completed) setCompleted(true);
  }, [lessonId]);

  const handleCompleteLesson = async () => {
    setIsLoading(true);
    setError(null);
    setNotice(null);

    // Local first. This is the record that belongs to the learner's device;
    // the Supabase row is only the copy that follows them to another one. A
    // failed sync therefore must not block the lesson or read as lost work.
    const local = markLessonComplete(lessonId);
    if (local.saved) setCompleted(true);

    // An anonymous learner has no account copy to write, and that is a normal
    // state, not a failure: the local record is the whole record. Saying
    // "sign in to save" here would be false after the fix that made this
    // module exist, so the button must do the local write and stop.
    if (!signedIn) {
      setError(local.saved ? null : LESSON_NOT_SAVED);
      setIsLoading(false);
      if (local.saved) setNotice(SAVED_IN_BROWSER);
      return;
    }

    const firstOnAccount = !isCompleted;

    try {
      const supabase = await accountClient();
      if (!supabase) throw new Error("Accounts are not configured");

      // Get current user
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("No account session");

      // Update or create progress record
      const { error: upsertError } = await supabase
        .from("user_progress")
        .upsert({
          user_id: user.id,
          lesson_id: lessonId,
          completed: true,
          attempts: firstOnAccount ? 1 : undefined, // Only increment on first server completion
          last_attempt_at: new Date().toISOString(),
          completed_at: new Date().toISOString(),
        }, {
          onConflict: 'user_id,lesson_id',
        });

      if (upsertError) throw upsertError;

      // Update user profile stats. These are a derived convenience, not the
      // record: if this half fails the progress row has still reached the
      // account, so it must not turn into a "didn't sync" sentence.
      if (firstOnAccount) {
        try {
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
        } catch {
          // The completion is saved; a stale total is not the learner's problem.
        }
      }

      setSynced(true);
      router.refresh();
    } catch (err) {
      setError(local.saved ? describeFailure("lesson-sync", err) : LESSON_NOT_SAVED);
    } finally {
      setIsLoading(false);
    }
  };

  const handlePracticeAgain = async () => {
    setIsLoading(true);
    setError(null);
    setNotice(null);

    // An attempt is progress too, so it is recorded here before the account
    // write is attempted.
    const local = markLessonAttempt(lessonId);

    if (!signedIn) {
      setError(local.saved ? null : LESSON_ATTEMPT_NOT_SAVED);
      setIsLoading(false);
      if (local.saved) setNotice(SAVED_IN_BROWSER);
      return;
    }

    try {
      const supabase = await accountClient();
      if (!supabase) throw new Error("Accounts are not configured");

      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("No account session");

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
      setError(
        local.saved ? describeFailure("lesson-attempt", err) : LESSON_ATTEMPT_NOT_SAVED,
      );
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
              {/* These phrases have no recorded clip and no phrase-level
                  speaking drill, so the old "Coming Soon" buttons were two
                  dead ends in every lesson card. The spoken practice that does
                  exist is one route away, and it is linked once, below. */}
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="outline" size="sm">
                  <Link href="/drills/speaking">Speaking drill</Link>
                </Button>
                <Button asChild variant="ghost" size="sm">
                  <Link href="/drills/tone">Tone drill</Link>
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

      {notice && (
        <div
          role="status"
          className="mb-4 rounded-chip border border-border bg-surface p-4 text-sm text-text-muted"
        >
          {notice}
        </div>
      )}

      {/* Actions — identical for signed-out and signed-in learners. The only
          difference is whether an account copy is attempted after the local
          write, so an anonymous learner is not handed a dead button. */}
      <div className="flex flex-wrap gap-4">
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
          disabled={isLoading || synced || (!signedIn && completed)}
        >
          {synced
            ? "Completed"
            : isLoading
              ? completed
                ? "Saving..."
                : "Completing..."
              : completed
                ? signedIn
                  ? "Save to account"
                  : "Saved in this browser"
                : "Complete Lesson"}
        </Button>
      </div>

      {!signedIn && (
        <p className="mt-3 text-xs leading-relaxed text-text-muted">
          Completion and attempts are stored in this browser.{" "}
          <Link
            href="/auth/login"
            className="font-medium text-brand underline underline-offset-4"
          >
            Sign in to carry this across devices
          </Link>
          .
        </p>
      )}
    </>
  );
}
