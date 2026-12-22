import type { Metadata } from "next";
import { LocalProgress } from "@/components/progress/LocalProgress";
import { createClient } from "@/lib/supabase/server";
import { AchievementSystem } from "@/components/game/AchievementSystem";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getUnits } from "@/lib/content/load";
import { displaySerif } from "@/lib/fonts/display";
import { Trophy, TrendingUp, Calendar, Target } from 'lucide-react';

const SESSION_LABELS: Record<string, string> = {
  radical_recognition: "Character parts",
  character_building: "Character builder",
  writing: "Writing practice",
  vocabulary: "Vocabulary practice",
  vocabulary_drill: "Vocabulary practice",
  tone: "Tone practice",
  tone_drill: "Tone practice",
  listening: "Listening practice",
  listening_drill: "Listening practice",
  reading: "Reading practice",
  speaking: "Speaking practice",
  speaking_drill: "Speaking practice",
  dictation: "Dictation",
  drill: "Practice",
};

/** Practice history stores snake_case keys; a learner should never see one. */
function sessionLabel(type: string): string {
  const known = SESSION_LABELS[type];
  if (known) return known;
  const words = type.replace(/[_-]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Practice session";
}

export const metadata: Metadata = {
  title: "Progress",
};

const UNITS_TOTAL = getUnits().length;

function supabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}

export default async function ProgressPage() {
  // Progress is not a members-only room. Without an account the page shows
  // this browser's own evidence; signed-in learners keep the full dashboard.
 if (!supabaseConfigured()) {
 return <LocalProgress unitsTotal={UNITS_TOTAL} />;
 }
 const supabase = await createClient();
 const { data, error } = await supabase.auth.getUser();
 if (error || !data?.user) {
 return <LocalProgress unitsTotal={UNITS_TOTAL} />;
 }
 // Fetch user progress data
 const { data: profile } = await supabase
 .from("profiles")
 .select("*")
 .eq("id", data.user.id)
 .single();
 const { data: gameProgress } = await supabase
 .from("user_game_progress")
 .select("*")
 .eq("user_id", data.user.id)
 .single();
 const { data: achievements } = await supabase
 .from("user_achievements")
 .select("*")
 .eq("user_id", data.user.id)
 .order("unlocked_at", { ascending: false });
 const { data: sessions } = await supabase
 .from("practice_sessions")
 .select("*")
 .eq("user_id", data.user.id)
 // `practice_sessions` records `started_at` and `completed_at`; there is no
 // `session_date` column. Ordering by one that does not exist made PostgREST
 // reject the query, so the recent-sessions card never rendered for anyone.
 .order("completed_at", { ascending: false, nullsFirst: false })
 .limit(10);
 const totalXP = gameProgress?.total_xp || 0;
 const currentLevel = gameProgress?.current_level || 1;
 const streak = gameProgress?.daily_streak || 0;
 return (
 <div className={`min-h-surface bg-background ${displaySerif.variable}`}>
 <div className="container mx-auto px-4 py-8">
 <div className="mb-8">
 <h1 className="font-display text-display text-text mb-2">
 Progress & Achievements
 </h1>
 <p className="text-text-muted">
            Track your learning journey and celebrate your wins
 </p>
 </div>
 {/* Stats Overview */}
 <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
 <Card className="border border-border shadow-panel">
 <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
 <CardTitle className="text-sm font-medium">Level</CardTitle>
 <Trophy className="h-4 w-4 text-warning" />
 </CardHeader>
 <CardContent>
 <div className="text-3xl font-bold">{currentLevel}</div>
 </CardContent>
 </Card>
 <Card className="border border-border shadow-panel">
 <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
 <CardTitle className="text-sm font-medium">Total XP</CardTitle>
 <TrendingUp className="h-4 w-4 text-brand" />
 </CardHeader>
 <CardContent>
 <div className="text-3xl font-bold">{totalXP.toLocaleString("en-US")}</div>
 </CardContent>
 </Card>
 <Card className="border border-border shadow-panel">
 <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
 <CardTitle className="text-sm font-medium">Streak</CardTitle>
 <Calendar className="h-4 w-4 text-warning" />
 </CardHeader>
 <CardContent>
 <div className="text-3xl font-bold">{streak}</div>
 </CardContent>
 </Card>
 <Card className="border border-border shadow-panel">
 <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
 <CardTitle className="text-sm font-medium">Achievements</CardTitle>
 <Target className="h-4 w-4 text-success" />
 </CardHeader>
 <CardContent>
 <div className="text-3xl font-bold">{achievements?.length || 0}</div>
 </CardContent>
 </Card>
 </div>
 {/* Achievements */}
 <div className="mb-8">
 <AchievementSystem userId={data.user.id} />
 </div>
 {/* Recent Sessions */}
 {sessions && sessions.length > 0 && (
 <Card className="border border-border shadow-panel">
 <CardHeader>
 <CardTitle>Recent Practice Sessions</CardTitle>
 </CardHeader>
 <CardContent>
 <div className="space-y-4">
 {sessions.map((session) => (
 <div
 key={session.id}
 className="flex items-center justify-between p-4 bg-background rounded-chip"
 >
 <div>
                  <p className="font-medium">{sessionLabel(session.session_type)}</p>
 <p className="text-sm text-text-muted">
 {new Date(session.completed_at ?? session.started_at).toLocaleDateString("en-US")}
 </p>
 </div>
 <div className="text-right">
 <p className="font-bold text-success">
 {/* There is no stored accuracy column; it is `correct_answers` over
     `total_questions`, and a session with no questions has no percentage
     rather than a confident 0%. */}
 {session.total_questions && session.total_questions > 0
 ? `${Math.round(((session.correct_answers ?? 0) / session.total_questions) * 100)}%`
 : "—"}
 </p>
 <p className="text-sm text-text-muted">
 +{session.xp_earned || 0} XP
 </p>
 </div>
 </div>
 ))}
 </div>
 </CardContent>
 </Card>
 )}
 </div>
 </div>
 );
}
