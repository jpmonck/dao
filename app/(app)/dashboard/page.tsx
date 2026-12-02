import type { Metadata } from "next";
import { redirect } from 'next/navigation';
import { createClient } from "@/lib/supabase/server";
import { supabaseConfigured } from "@/lib/supabase/configured";
import { LearningPathManager } from "@/lib/curriculum/path-manager";
import {
  getCurriculumStage,
  PROFICIENCY_LEVELS,
  type ProficiencyLevel,
} from "@/lib/curriculum/structure";
import { DashboardContent } from "@/components/dashboard/DashboardContent";
import { TodayPanel } from "@/components/dashboard/TodayPanel";
import { displaySerif } from "@/lib/fonts/display";
import { MotionProvider } from "@/components/motion/motion-provider";

export const metadata: Metadata = {
  title: "Dashboard",
};

export default async function DashboardPage() {
  // With no account system installed there is no login to complete, so send a
  // reader to the part of the product that needs no account at all.
  if (!supabaseConfigured()) redirect("/today");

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

  // Get learning path progress
  let overallProgress: {
    currentLevel: ProficiencyLevel;
    progressPercent: number;
    totalHoursStudied: number;
    streakDays: number;
  };
  let levelProgress: {
    level: ProficiencyLevel;
    progressPercentage: number;
    objectivesCompleted: number;
    totalObjectives: number;
  };
  try {
    const pathManager = new LearningPathManager(supabase);
    const path = await pathManager.getOverallProgress(data.user.id);
    const levelPercent = await pathManager.getLevelProgress(data.user.id);
    const userPath = await pathManager.getUserPath(data.user.id);
    const stage = getCurriculumStage(path.currentLevel);
    const objectivesCompleted =
      userPath?.completedObjectives.filter((id) =>
        stage.objectives.some((objective) => objective.id === id)
      ).length || 0;

    overallProgress = {
      currentLevel: path.currentLevel,
      progressPercent: path.progressPercent,
      totalHoursStudied: path.hoursStudied,
      streakDays: userPath?.streakDays || 0,
    };
    levelProgress = {
      level: path.currentLevel,
      progressPercentage: levelPercent,
      objectivesCompleted,
      totalObjectives: stage.objectives.length,
    };
  } catch (error) {
    console.error('Error loading learning path:', error);
    // Set defaults if path loading fails
    overallProgress = {
      currentLevel: 'absolute-beginner',
      progressPercent: 0,
      totalHoursStudied: 0,
      streakDays: 0,
    };
    levelProgress = {
      level: 'absolute-beginner',
      progressPercentage: 0,
      objectivesCompleted: 0,
      totalObjectives: 0,
    };
  }

  // Review debt and finished units are optional: if the spine migration has not
  // been applied, the dashboard still renders with honest empty states.
  let dueCount: number | null = null;
  let completedUnitIds: string[] = [];
  try {
    const nowIso = new Date().toISOString();
    const { count } = await supabase
      .from("hsk_item_progress")
      .select("*", { count: "exact", head: true })
      .eq("user_id", data.user.id)
      .lte("due", nowIso)
      .not("state", "eq", "new");
    dueCount = count ?? 0;

    const { data: finished } = await supabase
      .from("hsk_lesson_sessions")
      .select("unit_id")
      .eq("user_id", data.user.id)
      .not("ended_at", "is", null);
    completedUnitIds = Array.from(
      new Set((finished ?? []).map((row) => row.unit_id as string)),
    );
  } catch {
    dueCount = null;
    completedUnitIds = [];
  }

  // A level counts as completed once the learner has moved past it. Derived
  // from the same ordered ladder the visualiser renders, so the checkmarks and
  // the "current" marker cannot disagree.
  const currentLevelIndex = PROFICIENCY_LEVELS.indexOf(overallProgress.currentLevel);
  const completedLevels: ProficiencyLevel[] =
    currentLevelIndex > 0 ? [...PROFICIENCY_LEVELS.slice(0, currentLevelIndex)] : [];

  return (
    <MotionProvider>
      <div className={`min-h-surface bg-background ${displaySerif.variable}`}>
        <div className="container mx-auto px-4 pt-6">
          <TodayPanel dueCount={dueCount} completedUnitIds={completedUnitIds} />
        </div>
        <DashboardContent
          profile={profile}
          lessons={lessons || []}
          progressMap={progressMap}
          sessionCount={sessionCount || 0}
          overallProgress={overallProgress}
          completedLevels={completedLevels}
          levelProgress={levelProgress}
        />
      </div>
    </MotionProvider>
  );
}
