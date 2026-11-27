import { redirect } from 'next/navigation';
import { createClient } from "@/lib/supabase/server";
import { MainNav } from "@/components/layout/main-nav";
import { useLanguage } from "@/lib/i18n/language-context";

export default async function VocabularyPage() {
  const supabase = await createClient();

  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user) {
    redirect("/auth/login");
  }

  // Fetch user's vocabulary progress
  const { data: vocabularyProgress } = await supabase
    .from('vocabulary_progress')
    .select('*')
    .eq('user_id', data.user.id)
    .order('last_reviewed', { ascending: false })
    .limit(100);

  // Fetch lexicon entries
  const { data: lexicon } = await supabase
    .from('chinese_lexicon')
    .select('*')
    .order('frequency_rank', { ascending: true })
    .limit(500);

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-purple-100 dark:from-slate-900 dark:to-slate-800">
      <MainNav />
      <div className="container mx-auto px-4 py-8">
        <div className="mb-8">
          <h1 className="text-4xl font-bold text-gray-900 dark:text-gray-100 mb-2">
            Vocabulary Library
          </h1>
          <p className="text-gray-600 dark:text-gray-400">
            Browse and practice Chinese vocabulary
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Stats Cards */}
          <div className="bg-white dark:bg-slate-800 rounded-xl shadow-lg p-6">
            <h3 className="text-sm font-medium text-gray-500 dark:text-gray-400 mb-2">Total Words</h3>
            <p className="text-3xl font-bold text-gray-900 dark:text-gray-100">
              {lexicon?.length || 0}
            </p>
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-xl shadow-lg p-6">
            <h3 className="text-sm font-medium text-gray-500 dark:text-gray-400 mb-2">Words Learned</h3>
            <p className="text-3xl font-bold text-gray-900 dark:text-gray-100">
              {vocabularyProgress?.length || 0}
            </p>
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-xl shadow-lg p-6">
            <h3 className="text-sm font-medium text-gray-500 dark:text-gray-400 mb-2">Mastery Rate</h3>
            <p className="text-3xl font-bold text-gray-900 dark:text-gray-100">
              {vocabularyProgress && vocabularyProgress.length > 0
                ? Math.round(
                    (vocabularyProgress.filter((v: any) => v.mastery_level >= 80).length /
                      vocabularyProgress.length) *
                      100
                  )
                : 0}
              %
            </p>
          </div>
        </div>

        {/* Vocabulary List */}
        <div className="mt-8">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-4">
            Vocabulary List
          </h2>
          <div className="bg-white dark:bg-slate-800 rounded-xl shadow-lg p-6">
            <p className="text-gray-600 dark:text-gray-400">
              Vocabulary browsing and flashcard features coming soon!
            </p>
            <p className="text-sm text-gray-500 dark:text-gray-500 mt-2">
              {lexicon?.length || 0} words available in database
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

