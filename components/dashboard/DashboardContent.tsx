'use client';

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import Link from "next/link";
import { BookOpen, MessageSquare, Award, TrendingUp, Sparkles } from 'lucide-react';
import { ProgressRing } from "@/components/dashboard/progress-ring";
import { LearningPathVisualizer } from "@/components/dashboard/learning-path-visualizer";
import { useLanguage } from "@/lib/i18n/language-context";
import { TextWithPinyinUnderneath } from "@/components/i18n/TextWithPinyin";
import type { ProficiencyLevel } from "@/lib/curriculum/structure";

interface DashboardContentProps {
  profile: any;
  lessons: any[];
  progressMap: Map<string, boolean>;
  sessionCount: number;
  overallProgress: {
    currentLevel: ProficiencyLevel;
    progressPercent: number;
    totalHoursStudied: number;
    streakDays: number;
  };
  /**
   * Levels the learner has already climbed past. Built on the server from the
   * one ordered ladder in `lib/curriculum/structure`, not guessed here.
   */
  completedLevels: ProficiencyLevel[];
  levelProgress: {
    level: string;
    progressPercentage: number;
    objectivesCompleted: number;
    totalObjectives: number;
  };
}

export function DashboardContent({
  profile,
  lessons,
  progressMap,
  sessionCount,
  overallProgress,
  completedLevels,
  levelProgress,
}: DashboardContentProps) {
  const { t, language } = useLanguage();

  return (
    <div className="container mx-auto px-4 py-8">
      {/* Hero Section */}
      <div className="mb-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="font-display text-display text-text mb-2">
              {language === 'zh-pinyin' ? (
                <TextWithPinyinUnderneath>
                  {t('dashboard.welcome')}，{profile?.display_name || t('dashboard.learner')}！
                </TextWithPinyinUnderneath>
              ) : (
                `${t('dashboard.welcome')}，${profile?.display_name || t('dashboard.learner')}！`
              )}
            </h1>
            <p className="text-text-muted">
              {language === 'zh-pinyin' ? (
                <TextWithPinyinUnderneath>{t('dashboard.continueLearning')}</TextWithPinyinUnderneath>
              ) : (
                t('dashboard.continueLearning')
              )}
            </p>
          </div>
          <div className="hidden md:flex items-center space-x-2">
            <Sparkles className="h-5 w-5 text-warning" />
            <span className="text-sm font-medium text-text-muted">
              {profile?.streak_days || 0}{' '}
              {language === 'zh-pinyin' ? (
                <TextWithPinyinUnderneath>{t('dashboard.streakDays')}</TextWithPinyinUnderneath>
              ) : (
                t('dashboard.streakDays')
              )}
            </span>
          </div>
        </div>

        {/* Progress Rings */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
          <Card className="shadow-panel">
            <CardContent className="pt-6">
              <ProgressRing
                progress={overallProgress.progressPercent}
                label={language === 'zh-pinyin' ? (
                  <TextWithPinyinUnderneath>{t('dashboard.overallProgress')}</TextWithPinyinUnderneath>
                ) : (
                  t('dashboard.overallProgress')
                )}
                metric={`${Math.round(overallProgress.progressPercent)}%`}
                color="blue"
              />
            </CardContent>
          </Card>

          <Card className="shadow-panel">
            <CardContent className="pt-6">
              <ProgressRing
                progress={levelProgress.progressPercentage}
                label={language === 'zh-pinyin' ? (
                  <TextWithPinyinUnderneath>{t('dashboard.currentLevel')}</TextWithPinyinUnderneath>
                ) : (
                  t('dashboard.currentLevel')
                )}
                metric={`${Math.round(levelProgress.progressPercentage)}%`}
                color="green"
              />
            </CardContent>
          </Card>

          <Card className="shadow-panel">
            <CardContent className="pt-6">
              <ProgressRing
                progress={(profile?.total_lessons_completed || 0) * 10}
                label={language === 'zh-pinyin' ? (
                  <TextWithPinyinUnderneath>{t('dashboard.lessonsCompleted')}</TextWithPinyinUnderneath>
                ) : (
                  t('dashboard.lessonsCompleted')
                )}
                metric={profile?.total_lessons_completed || 0}
                color="orange"
              />
            </CardContent>
          </Card>

          <Card className="shadow-panel">
            <CardContent className="pt-6">
              <ProgressRing
                progress={Math.min((profile?.streak_days || 0) * 10, 100)}
                label={language === 'zh-pinyin' ? (
                  <TextWithPinyinUnderneath>{t('dashboard.streak')}</TextWithPinyinUnderneath>
                ) : (
                  t('dashboard.streak')
                )}
                metric={`${profile?.streak_days || 0}${t('dashboard.days')}`}
                color="purple"
              />
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Learning Path Visualization */}
      <Card className="mb-8 shadow-panel">
        <CardHeader>
          <CardTitle className="text-2xl font-bold">
            {language === 'zh-pinyin' ? (
              <TextWithPinyinUnderneath>{t('dashboard.learningPath')}</TextWithPinyinUnderneath>
            ) : (
              t('dashboard.learningPath')
            )}
          </CardTitle>
          <p className="text-sm text-text-muted">
            {language === 'zh-pinyin' ? (
              <TextWithPinyinUnderneath>{t('dashboard.learningPathSubtitle')}</TextWithPinyinUnderneath>
            ) : (
              t('dashboard.learningPathSubtitle')
            )}
          </p>
        </CardHeader>
        <CardContent>
          <LearningPathVisualizer
            currentLevel={overallProgress.currentLevel}
            completedLevels={completedLevels}
          />
        </CardContent>
      </Card>

      {/* Quick Stats */}
      <div className="mb-8 grid gap-4 md:grid-cols-4">
        <Card className="shadow-panel transition-colors hover:border-text-muted">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              {language === 'zh-pinyin' ? (
                <TextWithPinyinUnderneath>{t('dashboard.lessonsCompletedLabel')}</TextWithPinyinUnderneath>
              ) : (
                t('dashboard.lessonsCompletedLabel')
              )}
            </CardTitle>
            <BookOpen className="h-4 w-4 text-brand" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {profile?.total_lessons_completed || 0}
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-panel transition-colors hover:border-text-muted">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              {language === 'zh-pinyin' ? (
                <TextWithPinyinUnderneath>{t('dashboard.streakLabel')}</TextWithPinyinUnderneath>
              ) : (
                t('dashboard.streakLabel')
              )}
            </CardTitle>
            <TrendingUp className="h-4 w-4 text-success" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {profile?.streak_days || 0} {t('dashboard.days')}
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-panel transition-colors hover:border-text-muted">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              {language === 'zh-pinyin' ? (
                <TextWithPinyinUnderneath>{t('dashboard.level')}</TextWithPinyinUnderneath>
              ) : (
                t('dashboard.level')
              )}
            </CardTitle>
            <Award className="h-4 w-4 text-warning" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold capitalize">
              {profile?.current_level || "beginner"}
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-panel transition-colors hover:border-text-muted">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              {language === 'zh-pinyin' ? (
                <TextWithPinyinUnderneath>{t('dashboard.practiceSessions')}</TextWithPinyinUnderneath>
              ) : (
                t('dashboard.practiceSessions')
              )}
            </CardTitle>
            <MessageSquare className="h-4 w-4 text-brand" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{sessionCount || 0}</div>
          </CardContent>
        </Card>
      </div>

      {/* Available Lessons */}
      <div className="mb-8">
        <h2 className="mb-4 text-h2 font-bold text-text">
          {language === 'zh-pinyin' ? (
            <TextWithPinyinUnderneath>{t('dashboard.availableLessons')}</TextWithPinyinUnderneath>
          ) : (
            t('dashboard.availableLessons')
          )}
        </h2>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {lessons?.map((lesson) => {
            const isCompleted = progressMap.get(lesson.id) || false;
            return (
              <Card key={lesson.id} className="transition-colors hover:border-text-muted">
                <CardHeader>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-medium uppercase text-text-muted">
                      {lesson.level}
                    </span>
                    <div className="flex gap-2">
                      <span className="rounded-full bg-brand/10 px-2 py-1 text-xs text-brand">
                        {lesson.speaking_style}
                      </span>
                      {isCompleted && (
                        <span className="rounded-full bg-success/10 px-2 py-1 text-xs text-success">
                          ✓
                        </span>
                      )}
                    </div>
                  </div>
                  <CardTitle className="text-lg">{lesson.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="mb-4 text-sm text-text-muted">
                    {lesson.description}
                  </p>
                  <Button asChild className="w-full" variant={isCompleted ? "outline" : "default"}>
                    <Link href={`/lesson/${lesson.id}`}>
                      {isCompleted ? t('dashboard.reviewLesson') : t('dashboard.startLesson')}
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>
              {language === 'zh-pinyin' ? (
                <TextWithPinyinUnderneath>{t('dashboard.practiceConversation')}</TextWithPinyinUnderneath>
              ) : (
                t('dashboard.practiceConversation')
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="mb-4 text-sm text-text-muted">
              {language === 'zh-pinyin' ? (
                <TextWithPinyinUnderneath>{t('dashboard.practiceConversationDesc')}</TextWithPinyinUnderneath>
              ) : (
                t('dashboard.practiceConversationDesc')
              )}
            </p>
            <Button asChild className="w-full">
              <Link href="/conversation">
                {language === 'zh-pinyin' ? (
                  <TextWithPinyinUnderneath>{t('dashboard.startConversation')}</TextWithPinyinUnderneath>
                ) : (
                  t('dashboard.startConversation')
                )}
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>
              {language === 'zh-pinyin' ? (
                <TextWithPinyinUnderneath>{t('dashboard.reviewProgress')}</TextWithPinyinUnderneath>
              ) : (
                t('dashboard.reviewProgress')
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="mb-4 text-sm text-text-muted">
              {language === 'zh-pinyin' ? (
                <TextWithPinyinUnderneath>{t('dashboard.reviewProgressDesc')}</TextWithPinyinUnderneath>
              ) : (
                t('dashboard.reviewProgressDesc')
              )}
            </p>
            <Button asChild variant="outline" className="w-full">
              <Link href="/conversation/history">
                {language === 'zh-pinyin' ? (
                  <TextWithPinyinUnderneath>{t('dashboard.viewHistory')}</TextWithPinyinUnderneath>
                ) : (
                  t('dashboard.viewHistory')
                )}
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

