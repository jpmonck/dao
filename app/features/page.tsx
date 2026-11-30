'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { BookOpen, Bot, Mic, Trophy } from 'lucide-react';

import { MainNav } from '@/components/layout/main-nav';
import { AchievementSystem } from '@/components/game/AchievementSystem';
import { TutorPersonalitySystem } from '@/components/ai-tutor/TutorPersonalitySystem';
import VoiceToneAnalysis from '@/components/voice/VoiceToneAnalysis';
import { displaySerif } from '@/lib/fonts/display';
import { useLanguage } from '@/lib/i18n/language-context';
import { readLocalReviewCards } from '@/lib/review/local';
import { cn } from '@/lib/utils';

const TAB_IDS = ['achievements', 'tutor', 'voice', 'srs'] as const;
type TabId = (typeof TAB_IDS)[number];

const TAB_ICONS: Record<TabId, typeof Trophy> = {
  achievements: Trophy,
  tutor: Bot,
  voice: Mic,
  srs: BookOpen,
};

const TAB_LABEL_KEYS: Record<TabId, string> = {
  achievements: 'features.tab.achievements',
  tutor: 'features.tab.tutor',
  voice: 'features.tab.voice',
  srs: 'features.tab.srs',
};

interface SrsStats {
  total: number;
  due: number;
  fresh: number;
  reviews: number;
  nextDue: number | null;
}

function readSrsStats(now: number): SrsStats {
  const cards = readLocalReviewCards();
  let due = 0;
  let fresh = 0;
  let reviews = 0;
  let nextDue: number | null = null;

  for (const entry of cards) {
    const time = entry.card.due.getTime();
    if (Number.isFinite(time) && time <= now) due += 1;
    if (Number.isFinite(time) && time > now && (nextDue === null || time < nextDue)) {
      nextDue = time;
    }
    if (entry.card.state === 'new') fresh += 1;
    if (Number.isFinite(entry.card.reps)) reviews += entry.card.reps;
  }

  return { total: cards.length, due, fresh, reviews, nextDue };
}

function nextDueLabel(
  nextDue: number | null,
  now: number,
  locale: string,
): string {
  if (nextDue === null) return '—';
  const delta = nextDue - now;
  const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const magnitude = Math.abs(delta);
  if (magnitude < 60_000) return format.format(Math.round(delta / 1000), 'second');
  if (magnitude < 3_600_000) return format.format(Math.round(delta / 60_000), 'minute');
  if (magnitude < 86_400_000) {
    return format.format(Math.round(delta / 3_600_000), 'hour');
  }
  return format.format(Math.round(delta / 86_400_000), 'day');
}

function Stat({
  label,
  value,
  tone = 'text-text',
}: {
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <div className="rounded-panel border border-border bg-surface p-3">
      <dt className="text-xs text-text-muted">{label}</dt>
      <dd className={cn('mt-1 text-2xl font-semibold tabular-nums', tone)}>
        {value}
      </dd>
    </div>
  );
}

export default function FeaturesPage() {
  const { language, t } = useLanguage();
  const [activeTab, setActiveTab] = useState<TabId>('achievements');
  const [stats, setStats] = useState<SrsStats | null>(null);
  const [now, setNow] = useState<number | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (activeTab !== 'srs') return;
    const read = () => {
      const clock = Date.now();
      setNow(clock);
      setStats(readSrsStats(clock));
    };
    read();
    window.addEventListener('focus', read);
    return () => window.removeEventListener('focus', read);
  }, [activeTab]);

  const onTabKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % TAB_IDS.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + TAB_IDS.length) % TAB_IDS.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = TAB_IDS.length - 1;
    else return;

    event.preventDefault();
    setActiveTab(TAB_IDS[next]);
    tabRefs.current[next]?.focus();
  };

  const locale = language === 'en' ? 'en-US' : 'zh-CN';

  return (
    <div className={cn('min-h-screen bg-background', displaySerif.variable)}>
      <MainNav />
      <main className="container mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <header className="mb-6">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-brand">
            {t('features.eyebrow')}
          </p>
          <h1 className="mt-2 font-display text-display text-text">
            {t('features.title')}
          </h1>
          <p className="mt-2 max-w-prose text-sm leading-relaxed text-text-muted">
            {t('features.lede')}
          </p>
        </header>

        <div
          role="tablist"
          aria-label={t('features.tabsLabel')}
          className="flex flex-wrap gap-2"
        >
          {TAB_IDS.map((id, index) => {
            const Icon = TAB_ICONS[id];
            const selected = activeTab === id;
            return (
              <button
                key={id}
                ref={(node) => {
                  tabRefs.current[index] = node;
                }}
                id={`features-tab-${id}`}
                role="tab"
                type="button"
                aria-selected={selected}
                aria-controls={`features-panel-${id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => setActiveTab(id)}
                onKeyDown={(event) => onTabKeyDown(event, index)}
                className={cn(
                  'inline-flex items-center gap-2 rounded-chip border px-4 py-2.5 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                  selected
                    ? 'border-transparent bg-brand text-brand-contrast shadow-panel'
                    : 'border-border bg-surface text-text-muted hover:bg-accent hover:text-text',
                )}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {t(TAB_LABEL_KEYS[id])}
              </button>
            );
          })}
        </div>

        <div className="mt-4 rounded-panel border border-border bg-surface p-5 shadow-panel sm:p-6">
          <div
            role="tabpanel"
            id="features-panel-achievements"
            aria-labelledby="features-tab-achievements"
            tabIndex={0}
            hidden={activeTab !== 'achievements'}
            className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
          >
            <p className="mb-4 max-w-prose text-sm leading-relaxed text-text-muted">
              {t('features.achievements.intro')}
            </p>
            <AchievementSystem />
            <Link
              href="/progress"
              className="mt-5 inline-flex rounded-chip border border-border bg-surface px-3 py-2 text-sm font-medium text-text transition-colors hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              {t('features.achievements.linkProgress')}
            </Link>
          </div>

          <div
            role="tabpanel"
            id="features-panel-tutor"
            aria-labelledby="features-tab-tutor"
            tabIndex={0}
            hidden={activeTab !== 'tutor'}
            className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
          >
            <TutorPersonalitySystem />
          </div>

          <div
            role="tabpanel"
            id="features-panel-voice"
            aria-labelledby="features-tab-voice"
            tabIndex={0}
            hidden={activeTab !== 'voice'}
            className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
          >
            <VoiceToneAnalysis />
          </div>

          <div
            role="tabpanel"
            id="features-panel-srs"
            aria-labelledby="features-tab-srs"
            tabIndex={0}
            hidden={activeTab !== 'srs'}
            className="space-y-5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
          >
            <div>
              <h2 className="text-xl font-semibold text-text">
                {t('features.tab.srs')}
              </h2>
              <p className="mt-1 max-w-prose text-sm leading-relaxed text-text-muted">
                {t('features.srs.intro')}
              </p>
            </div>

            {stats === null || now === null ? (
              <p role="status" className="text-sm text-text-muted">
                {t('features.srs.loading')}
              </p>
            ) : (
              <>
                <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <Stat
                    label={t('features.srs.cards')}
                    value={String(stats.total)}
                  />
                  <Stat
                    label={t('features.srs.due')}
                    value={String(stats.due)}
                    tone="text-brand"
                  />
                  <Stat
                    label={t('features.srs.fresh')}
                    value={String(stats.fresh)}
                  />
                  <Stat
                    label={t('features.srs.inRotation')}
                    value={String(stats.total - stats.fresh)}
                  />
                  <Stat
                    label={t('features.srs.reviews')}
                    value={String(stats.reviews)}
                  />
                  <Stat
                    label={t('features.srs.nextDue')}
                    value={nextDueLabel(stats.nextDue, now, locale)}
                  />
                </dl>

                {stats.total === 0 ? (
                  <p className="rounded-panel border border-dashed border-border p-4 text-sm text-text-muted">
                    {t('features.srs.empty')}
                  </p>
                ) : null}
              </>
            )}

            <Link
              href="/review"
              className="inline-flex rounded-chip bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              {t('features.srs.link')}
            </Link>

            <section
              aria-labelledby="srs-schedule-heading"
              className="rounded-panel border border-border bg-background/60 p-4"
            >
              <h3
                id="srs-schedule-heading"
                className="text-base font-semibold text-text"
              >
                {t('features.srs.scheduleTitle')}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-text-muted">
                {t('features.srs.scheduleBody1')}
              </p>
              <p className="mt-2 text-sm leading-relaxed text-text-muted">
                {t('features.srs.scheduleBody2')}
              </p>
              <p className="mt-2 text-sm leading-relaxed text-text-muted">
                {t('features.srs.scheduleBody3')}
              </p>
              <p className="mt-2 text-xs text-text-muted">
                {t('features.srs.unitsNote')}
              </p>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
