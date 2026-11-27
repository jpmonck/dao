import { LocalProgress } from "@/components/progress/LocalProgress";
import { createClient } from "@/lib/supabase/server";
import { MainNav } from "@/components/layout/main-nav";
import { AchievementSystem } from "@/components/game/AchievementSystem";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Trophy, TrendingUp, Calendar, Target } from 'lucide-react';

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
    return <LocalProgress />;
  }

  const supabase = await createClient();

  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user) {
    return <LocalProgress />;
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
    .order("session_date", { ascending: false })
    .limit(10);

  const totalXP = gameProgress?.total_xp || 0;
  const currentLevel = gameProgress?.current_level || 1;
  const streak = gameProgress?.daily_streak || 0;

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-purple-100 dark:from-slate-900 dark:to-slate-800">
      <MainNav />
      <div className="container mx-auto px-4 py-8">
        <div className="mb-8">
          <h1 className="text-4xl font-bold text-gray-900 dark:text-gray-100 mb-2">
            Progress & Achievements
          </h1>
          <p className="text-gray-600 dark:text-gray-400">
            Track your learning journey and celebrate your milestones
          </p>
        </div>

        {/* Stats Overview */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
          <Card className="border-0 shadow-lg">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Level</CardTitle>
              <Trophy className="h-4 w-4 text-yellow-500" />
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold">{currentLevel}</div>
            </CardContent>
          </Card>

          <Card className="border-0 shadow-lg">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total XP</CardTitle>
              <TrendingUp className="h-4 w-4 text-blue-500" />
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold">{totalXP.toLocaleString()}</div>
            </CardContent>
          </Card>

          <Card className="border-0 shadow-lg">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Streak</CardTitle>
              <Calendar className="h-4 w-4 text-orange-500" />
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold">{streak} 🔥</div>
            </CardContent>
          </Card>

          <Card className="border-0 shadow-lg">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Achievements</CardTitle>
              <Target className="h-4 w-4 text-green-500" />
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
          <Card className="border-0 shadow-lg">
            <CardHeader>
              <CardTitle>Recent Practice Sessions</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {sessions.map((session: any) => (
                  <div
                    key={session.id}
                    className="flex items-center justify-between p-4 bg-gray-50 dark:bg-slate-700 rounded-lg"
                  >
                    <div>
                      <p className="font-medium">{session.session_type}</p>
                      <p className="text-sm text-gray-500 dark:text-gray-400">
                        {new Date(session.session_date).toLocaleDateString()}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-green-600 dark:text-green-400">
                        {session.accuracy_percentage?.toFixed(0) || 0}%
                      </p>
                      <p className="text-sm text-gray-500 dark:text-gray-400">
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

