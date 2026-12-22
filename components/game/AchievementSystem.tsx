'use client';

import { useEffect, useState } from 'react';
import {
  Award,
  BookMarked,
  BookOpen,
  Calendar,
  CalendarDays,
  Flame,
  FolderOpen,
  Medal,
  Pencil,
  Puzzle,
  Repeat2,
  Sparkles,
  Star,
  Target,
  TrendingUp,
  Trophy,
  Zap,
  type LucideIcon,
} from 'lucide-react';

import { measureMilestones, readEvidence, standingOf } from '@/lib/atlas/evidence';
import { readPracticeLog } from '@/lib/drills/local-log';
import { readWritingProgress } from '@/lib/writing/curriculum';
import { readCompletedUnits } from '@/lib/hsk/local-progress';
import { useLanguage } from '@/lib/i18n/language-context';
import { isMastered, levelForXp, readLocalRadicals } from '@/lib/practice/local-progress';
import { readLocalReviewCards } from '@/lib/review/local';
// The account client is imported on demand inside `readAccountAchievementSnapshot`
// so the badge list can render from this browser's evidence without shipping
// the account library to every learner.
import { cn } from '@/lib/utils';

export type AchievementCategory =
  | 'consistency'
  | 'mastery'
  | 'exploration'
  | 'milestone';

export type AchievementTier = 'bronze' | 'silver' | 'gold' | 'platinum';

export interface Achievement {
  id: string;
  name: string;
  description: string;
  category: AchievementCategory;
  tier: AchievementTier;
  /**
   * A lucide component, not a glyph. The list is client-only and nothing
   * persists it (the account stores `achievement_id`), but a string here is
   * how the emoji scaffold crept back in.
   */
  icon: LucideIcon;
  xpReward: number;
  /** Translation keys. The English `name` / `description` stay as a fallback. */
  nameKey?: string;
  descriptionKey?: string;
  progress?: {
    current: number;
    required: number;
    percentage: number;
  };
  unlocked_at?: string;
  /** True when this browser's evidence satisfies the requirement. */
  unlocked?: boolean;
}

/**
 * Everything the achievement list reads. All of it is evidence the learner
 * produced; none of it is inferred from a login.
 */
export interface AchievementSnapshot {
  units: number;
  drills: number;
  correct: number;
  accuracy: number;
  longestRun: number;
  activeDays: number;
  longestDayStreak: number;
  cards: number;
  reviews: number;
  radicalsPracticed: number;
  radicalsMastered: number;
  xp: number;
  level: number;
  atlasCleared: number;
}

type MetricKey = keyof AchievementSnapshot;

interface AchievementDefinition
  extends Omit<Achievement, 'progress' | 'unlocked_at' | 'unlocked'> {
  metric: MetricKey;
  required: number;
  /**
   * Evidence that must exist before the metric is meaningful. "90% accuracy"
   * from one answer is not 90% accuracy.
   */
  gate?: { metric: MetricKey; required: number };
}

const EMPTY_SNAPSHOT: AchievementSnapshot = {
  units: 0,
  drills: 0,
  correct: 0,
  accuracy: 0,
  longestRun: 0,
  activeDays: 0,
  longestDayStreak: 0,
  cards: 0,
  reviews: 0,
  radicalsPracticed: 0,
  radicalsMastered: 0,
  xp: 0,
  level: 1,
  atlasCleared: 0,
};

const METRIC_KEYS: MetricKey[] = [
  'units',
  'drills',
  'correct',
  'accuracy',
  'longestRun',
  'activeDays',
  'longestDayStreak',
  'cards',
  'reviews',
  'radicalsPracticed',
  'radicalsMastered',
  'xp',
  'level',
  'atlasCleared',
];

/**
 * One definition list for every caller. Local evidence and an account row are
 * both reduced to `AchievementSnapshot`, so a badge means the same thing on
 * `/features` and `/progress`.
 */
export const ACHIEVEMENT_DEFINITIONS: ReadonlyArray<AchievementDefinition> = [
  {
    id: 'first-unit',
    name: 'First Unit',
    description: 'Complete one HSK unit.',
    nameKey: 'achievements.firstUnit.name',
    descriptionKey: 'achievements.firstUnit.desc',
    category: 'milestone',
    tier: 'bronze',
    icon: BookOpen,
    xpReward: 100,
    metric: 'units',
    required: 1,
  },
  {
    id: 'five-units',
    name: 'Five Units',
    description: 'Complete five HSK units.',
    nameKey: 'achievements.fiveUnits.name',
    descriptionKey: 'achievements.fiveUnits.desc',
    category: 'milestone',
    tier: 'silver',
    icon: BookMarked,
    xpReward: 300,
    metric: 'units',
    required: 5,
  },
  {
    id: 'first-answer',
    name: 'First Answer',
    description: 'Answer one practice question.',
    nameKey: 'achievements.firstAnswer.name',
    descriptionKey: 'achievements.firstAnswer.desc',
    category: 'consistency',
    tier: 'bronze',
    icon: Pencil,
    xpReward: 50,
    metric: 'drills',
    required: 1,
  },
  {
    id: 'fifty-answers',
    name: 'Fifty Answers',
    description: 'Answer fifty practice questions.',
    nameKey: 'achievements.fiftyAnswers.name',
    descriptionKey: 'achievements.fiftyAnswers.desc',
    category: 'consistency',
    tier: 'silver',
    icon: Target,
    xpReward: 200,
    metric: 'drills',
    required: 50,
  },
  {
    id: 'five-hundred-answers',
    name: 'Five Hundred Answers',
    description: 'Answer five hundred practice questions.',
    nameKey: 'achievements.fiveHundredAnswers.name',
    descriptionKey: 'achievements.fiveHundredAnswers.desc',
    category: 'consistency',
    tier: 'gold',
    icon: Medal,
    xpReward: 800,
    metric: 'drills',
    required: 500,
  },
  {
    id: 'three-days',
    name: 'Three Days',
    description: 'Practise on three different days.',
    nameKey: 'achievements.threeDays.name',
    descriptionKey: 'achievements.threeDays.desc',
    category: 'consistency',
    tier: 'bronze',
    icon: Calendar,
    xpReward: 100,
    metric: 'activeDays',
    required: 3,
  },
  {
    id: 'weekly-habit',
    name: 'Weekly Habit',
    description: 'Practise on seven different days.',
    nameKey: 'achievements.weeklyHabit.name',
    descriptionKey: 'achievements.weeklyHabit.desc',
    category: 'consistency',
    tier: 'silver',
    icon: CalendarDays,
    xpReward: 250,
    metric: 'activeDays',
    required: 7,
  },
  {
    id: 'streak-seven',
    name: 'Seven-Day Streak',
    description: 'Practise on seven consecutive days.',
    nameKey: 'achievements.streakSeven.name',
    descriptionKey: 'achievements.streakSeven.desc',
    category: 'consistency',
    tier: 'gold',
    icon: Flame,
    xpReward: 400,
    metric: 'longestDayStreak',
    required: 7,
  },
  {
    id: 'clean-run',
    name: 'Clean Run',
    description: 'Answer ten items in a row correctly.',
    nameKey: 'achievements.cleanRun.name',
    descriptionKey: 'achievements.cleanRun.desc',
    category: 'mastery',
    tier: 'silver',
    icon: Zap,
    xpReward: 250,
    metric: 'longestRun',
    required: 10,
  },
  {
    id: 'steady-hand',
    name: 'Steady Hand',
    description: 'Keep 90% accuracy over at least one hundred answers.',
    nameKey: 'achievements.steadyHand.name',
    descriptionKey: 'achievements.steadyHand.desc',
    category: 'mastery',
    tier: 'platinum',
    icon: Award,
    xpReward: 1000,
    metric: 'accuracy',
    required: 90,
    gate: { metric: 'drills', required: 100 },
  },
  {
    id: 'first-review',
    name: 'First Review',
    description: 'Rate one spaced-review card.',
    nameKey: 'achievements.firstReview.name',
    descriptionKey: 'achievements.firstReview.desc',
    category: 'exploration',
    tier: 'bronze',
    icon: Repeat2,
    xpReward: 75,
    metric: 'reviews',
    required: 1,
  },
  {
    id: 'hundred-cards',
    name: 'Hundred Cards',
    description: 'Keep one hundred review cards in this browser.',
    nameKey: 'achievements.hundredCards.name',
    descriptionKey: 'achievements.hundredCards.desc',
    category: 'exploration',
    tier: 'silver',
    icon: FolderOpen,
    xpReward: 300,
    metric: 'cards',
    required: 100,
  },
  {
    id: 'first-radical',
    name: 'First Radical',
    description: 'Practise one radical.',
    nameKey: 'achievements.firstRadical.name',
    descriptionKey: 'achievements.firstRadical.desc',
    category: 'exploration',
    tier: 'bronze',
    icon: Puzzle,
    xpReward: 75,
    metric: 'radicalsPracticed',
    required: 1,
  },
  {
    id: 'radical-expert',
    name: 'Radical Expert',
    description: 'Master ten radicals.',
    nameKey: 'achievements.radicalExpert.name',
    descriptionKey: 'achievements.radicalExpert.desc',
    category: 'mastery',
    tier: 'gold',
    icon: Star,
    xpReward: 600,
    metric: 'radicalsMastered',
    required: 10,
  },
  {
    id: 'level-ten',
    name: 'Level 10',
    description: 'Reach level 10 in radical practice.',
    nameKey: 'achievements.levelTen.name',
    descriptionKey: 'achievements.levelTen.desc',
    category: 'milestone',
    tier: 'silver',
    icon: TrendingUp,
    xpReward: 500,
    metric: 'level',
    required: 10,
  },
  {
    id: 'atlas-five',
    name: 'Five Capabilities',
    description: 'Clear five atlas capabilities with measured evidence.',
    nameKey: 'achievements.atlasFive.name',
    descriptionKey: 'achievements.atlasFive.desc',
    category: 'milestone',
    tier: 'gold',
    icon: Sparkles,
    xpReward: 750,
    metric: 'atlasCleared',
    required: 5,
  },
];

interface AchievementSystemProps {
  userId?: string;
  /**
   * Pre-computed evidence. `/progress` may one day pass its server rows here;
   * when omitted the component reads this browser, and when `userId` is also
   * present it merges the account copy in without making the browser wait.
   */
  progress?: AchievementSnapshot;
}

function finite(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0;
}

function longestCorrectRun(attempts: ReadonlyArray<{ correct: boolean }>): number {
  let run = 0;
  let longest = 0;
  for (const attempt of attempts) {
    if (attempt.correct) {
      run += 1;
      if (run > longest) longest = run;
    } else {
      run = 0;
    }
  }
  return longest;
}

function dayStreak(days: ReadonlyArray<string>): number {
  const sorted = [...new Set(days)].sort();
  let longest = 0;
  let current = 0;
  let previous: number | null = null;
  for (const day of sorted) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    const time = Date.parse(`${day}T00:00:00.000Z`);
    if (!Number.isFinite(time)) continue;
    current = previous !== null && time - previous === 86_400_000 ? current + 1 : 1;
    if (current > longest) longest = current;
    previous = time;
  }
  return longest;
}

/**
 * Read the evidence this browser already holds. Pure with respect to the
 * network, and safe under blocked storage: every store fails closed.
 */
export function readLocalAchievementSnapshot(storage?: Storage): AchievementSnapshot {
  const log = readPracticeLog(storage);
  const cards = readLocalReviewCards(storage);
  const radicals = readLocalRadicals(storage);
  const units = readCompletedUnits(storage).length;

  const correct = log.filter((attempt) => attempt.correct).length;
  const activeDays = new Set(log.map((attempt) => attempt.at.slice(0, 10))).size;
  const reviews = cards.reduce((sum, card) => sum + finite(card.card.reps), 0);
  const radicalRows = Object.values(radicals.radicals);
  const radicalsMastered = radicalRows.filter((row) => isMastered(row)).length;

  // Measure the drill log here as well as on /progress, so a capability the
  // evidence already supports does not wait for another page to be visited.
  const standing = standingOf([
    ...readEvidence(storage),
    ...measureMilestones(log, new Date(), readWritingProgress(storage)),
  ]);

  return {
    units,
    drills: log.length,
    correct,
    accuracy: log.length > 0 ? Math.round((correct / log.length) * 100) : 0,
    longestRun: longestCorrectRun(log),
    activeDays,
    longestDayStreak: dayStreak(log.map((attempt) => attempt.at.slice(0, 10))),
    cards: cards.length,
    reviews,
    radicalsPracticed: radicalRows.length,
    radicalsMastered,
    xp: finite(radicals.xp),
    level: levelForXp(finite(radicals.xp)),
    atlasCleared: standing.cleared,
  };
}

async function readAccountAchievementSnapshot(userId: string): Promise<{
  snapshot: AchievementSnapshot;
  unlocked: Map<string, string>;
}> {
  // Loaded on demand: the account client is ~250 kB and this function only runs
  // for a signed-in learner asking for the cloud copy. The page's own badge list
  // renders from the browser's evidence before this ever resolves, so keeping
  // the import out of first-load JS costs nothing but a short delay on a merge.
  const { createOptionalClient } = await import("@/lib/supabase/client");
  const supabase = createOptionalClient();
  if (!supabase) throw new Error("accounts are not configured");
  const [game, sessions, unlocked] = await Promise.all([
    supabase
      .from('user_game_progress')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle(),
    supabase.from('practice_sessions').select('*').eq('user_id', userId),
    // `user_achievements` has no `achievement_id` column. Selecting one made
    // PostgREST reject this query, which made the whole `Promise.all` reject,
    // which made every signed-in learner fall back to "account copy
    // unavailable" and never merge their account at all. Read the columns the
    // table has.
    supabase
      .from('user_achievements')
      .select('achievement_name, unlocked_at')
      .eq('user_id', userId),
  ]);

  // A failed read is not an empty account. Keep the local evidence and say the
  // account copy was unavailable rather than claiming a merge that never ran.
  if (game.error || sessions.error || unlocked.error) {
    throw new Error('account progress unavailable');
  }

  const rows = (sessions.data ?? []) as Array<Record<string, unknown>>;
  // `practice_sessions` counts questions, not "items": there is no
  // `items_practiced` column, so this used to sum zeros and report every
  // signed-in learner as having practised nothing.
  const drills = rows.reduce((sum, row) => sum + finite(row.total_questions), 0);
  const correct = rows.reduce((sum, row) => sum + finite(row.correct_answers), 0);
  const days = rows
    .map((row) => String(row.completed_at ?? row.started_at ?? '').slice(0, 10))
    .filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day));
  const gameRow = (game.data ?? {}) as Record<string, unknown>;
  const xp = finite(gameRow.total_xp);
  const level = finite(gameRow.current_level) || levelForXp(xp);

  const unlockedRows = (unlocked.data ?? []) as Array<Record<string, unknown>>;
  const unlockedMap = new Map<string, string>();
  const definitionIdByName = new Map(
    ACHIEVEMENT_DEFINITIONS.map((definition) => [definition.name, definition.id] as const),
  );
  for (const row of unlockedRows) {
    if (typeof row.achievement_name !== 'string') continue;
    if (typeof row.unlocked_at !== 'string') continue;
    // The account stores the display name; the list is keyed by id. A row whose
    // name no longer matches a definition is left alone rather than invented
    // into one — a renamed badge should disappear, not attach to a stranger.
    const id = definitionIdByName.get(row.achievement_name);
    if (!id) continue;
    unlockedMap.set(id, row.unlocked_at);
  }

  return {
    snapshot: {
      ...EMPTY_SNAPSHOT,
      drills,
      correct,
      accuracy: drills > 0 ? Math.round((correct / drills) * 100) : 0,
      activeDays: new Set(days).size,
      longestDayStreak: dayStreak(days),
      xp,
      level,
    },
    unlocked: unlockedMap,
  };
}

/** Take the larger count from each source; accuracy follows the larger sample. */
function mergeSnapshots(
  local: AchievementSnapshot,
  account: AchievementSnapshot,
): AchievementSnapshot {
  const primary = local.drills >= account.drills ? local : account;
  const merged = { ...local };
  for (const key of METRIC_KEYS) {
    merged[key] = Math.max(local[key], account[key]);
  }
  merged.drills = primary.drills;
  merged.correct = primary.correct;
  merged.accuracy = primary.accuracy;
  return merged;
}

function definitionProgress(
  definition: AchievementDefinition,
  snapshot: AchievementSnapshot,
): { current: number; required: number; percentage: number; unlocked: boolean } {
  const current = snapshot[definition.metric];
  const gateMet =
    !definition.gate ||
    snapshot[definition.gate.metric] >= definition.gate.required;
  const percentage = Math.max(
    0,
    Math.min(100, Math.round((current / Math.max(1, definition.required)) * 100)),
  );
  return {
    current,
    required: definition.required,
    percentage,
    unlocked: gateMet && current >= definition.required,
  };
}

const FILTERS: ReadonlyArray<{
  id: 'all' | AchievementCategory;
  labelKey: string;
}> = [
  { id: 'all', labelKey: 'achievements.all' },
  { id: 'consistency', labelKey: 'achievements.consistency' },
  { id: 'mastery', labelKey: 'achievements.mastery' },
  { id: 'exploration', labelKey: 'achievements.exploration' },
  { id: 'milestone', labelKey: 'achievements.milestones' },
];

const TIER_LABEL: Record<AchievementTier, string> = {
  bronze: 'bronze',
  silver: 'silver',
  gold: 'gold',
  platinum: 'platinum',
};

export function AchievementSystem({ userId, progress }: AchievementSystemProps) {
  const { t } = useLanguage();
  const [snapshot, setSnapshot] = useState<AchievementSnapshot | null>(
    progress ?? null,
  );
  const [accountUnlocked, setAccountUnlocked] = useState<Map<string, string>>(
    () => new Map(),
  );
  const [source, setSource] = useState<'local' | 'account' | 'account-unavailable'>(
    progress ? 'account' : 'local',
  );
  const [filter, setFilter] = useState<'all' | AchievementCategory>('all');
  const [showUnlockedOnly, setShowUnlockedOnly] = useState(false);

  useEffect(() => {
    let cancelled = false;

    if (progress) {
      setSnapshot(progress);
      setSource('account');
      return () => {
        cancelled = true;
      };
    }

    // Synchronous and local: the tab renders real evidence on the first
    // effect, not a spinner that waits for an account that may not exist.
    setSnapshot(readLocalAchievementSnapshot());
    setSource('local');

    if (!userId) {
      return () => {
        cancelled = true;
      };
    }

    void (async () => {
      try {
        const account = await readAccountAchievementSnapshot(userId);
        if (cancelled) return;
        setSnapshot((current) =>
          current ? mergeSnapshots(current, account.snapshot) : account.snapshot,
        );
        setAccountUnlocked(account.unlocked);
        setSource('account');
      } catch {
        if (!cancelled) setSource('account-unavailable');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userId, progress]);

  const localise = (key: string | undefined, fallback: string): string => {
    if (!key) return fallback;
    const value = t(key);
    return value === key ? fallback : value;
  };

  const achievements: Achievement[] = snapshot
    ? ACHIEVEMENT_DEFINITIONS.map((definition) => {
        const state = definitionProgress(definition, snapshot);
        const unlockedAt = accountUnlocked.get(definition.id);
        // An account row is a real unlock even if the browser's counters are
        // behind (new device, cleared storage). Do not draw it at 0%.
        const progress = unlockedAt
          ? {
              current: state.required,
              required: state.required,
              percentage: 100,
            }
          : {
              current: Math.min(state.current, state.required),
              required: state.required,
              percentage: state.percentage,
            };
        return {
          ...definition,
          name: localise(definition.nameKey, definition.name),
          description: localise(
            definition.descriptionKey,
            definition.description,
          ),
          progress,
          unlocked: Boolean(unlockedAt) || state.unlocked,
          unlocked_at: unlockedAt,
        };
      })
    : [];

  const filtered = achievements.filter((achievement) => {
    const unlocked = achievement.unlocked === true || Boolean(achievement.unlocked_at);
    if (filter !== 'all' && achievement.category !== filter) return false;
    if (showUnlockedOnly && !unlocked) return false;
    return true;
  });

  const unlockedCount = achievements.filter(
    (achievement) => achievement.unlocked === true || Boolean(achievement.unlocked_at),
  ).length;

  if (!snapshot) {
    return (
      <div
        role="status"
        className="rounded-panel border border-border bg-surface p-5 text-sm text-text-muted"
      >
        {t('features.achievements.loading')}
      </div>
    );
  }

  const sourceLabel =
    source === 'account'
      ? t('features.achievements.sourceAccount')
      : source === 'account-unavailable'
        ? t('features.achievements.sourceUnavailable')
        : t('features.achievements.sourceLocal');

  return (
    <section aria-labelledby="achievements-heading" className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id="achievements-heading"
            className="flex items-center gap-2 text-xl font-semibold text-text"
          >
            <Trophy className="h-5 w-5 text-warning" aria-hidden="true" />
            {t('achievements.title')}
          </h2>
          <p className="mt-1 text-sm text-text-muted">
            {unlockedCount} / {achievements.length} {t('achievements.unlocked')}
          </p>
          <p className="mt-1 text-xs text-text-muted">{sourceLabel}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label={t('achievements.title')}>
        {FILTERS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            aria-pressed={filter === entry.id}
            onClick={() => setFilter(entry.id)}
            className={cn(
              'rounded-chip border px-3 py-1.5 text-sm font-medium transition-colors',
              filter === entry.id
                ? 'border-transparent bg-brand text-brand-contrast'
                : 'border-border bg-surface text-text-muted hover:bg-accent hover:text-text',
            )}
          >
            {t(entry.labelKey)}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={showUnlockedOnly}
          onClick={() => setShowUnlockedOnly((current) => !current)}
          className={cn(
            'rounded-chip border px-3 py-1.5 text-sm font-medium transition-colors',
            showUnlockedOnly
              ? 'border-transparent bg-success text-on-success'
              : 'border-border bg-surface text-text-muted hover:bg-accent hover:text-text',
          )}
        >
          {t('achievements.unlockedOnly')}
        </button>
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-panel border border-dashed border-border p-5 text-sm text-text-muted">
          {t('achievements.unlockedOnly')}: 0
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((achievement) => (
            <AchievementCard key={achievement.id} achievement={achievement} />
          ))}
        </ul>
      )}
    </section>
  );
}

function AchievementCard({ achievement }: { achievement: Achievement }) {
  const { t } = useLanguage();
  const isUnlocked =
    achievement.unlocked === true || Boolean(achievement.unlocked_at);
  const progress = achievement.progress;

  return (
    <li
      className={cn(
        'rounded-panel border p-4',
        isUnlocked
          ? 'border-success/40 bg-success/10'
          : 'border-border bg-surface',
      )}
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center" aria-hidden="true">
          <achievement.icon className="h-5 w-5 text-text-muted" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold text-text">{achievement.name}</h3>
          <p className="mt-0.5 text-sm leading-relaxed text-text-muted">
            {achievement.description}
          </p>
        </div>
        {isUnlocked ? (
          <Award className="h-5 w-5 shrink-0 text-success" aria-label={t('achievements.unlocked')} />
        ) : null}
      </div>

      {progress ? (
        <div className="mt-3">
          <div className="flex items-center justify-between text-xs text-text-muted">
            <span className="tabular-nums">
              {progress.current} / {progress.required}
            </span>
            <span className="tabular-nums">{progress.percentage}%</span>
          </div>
          <div
            className="mt-1 h-2 w-full overflow-hidden rounded-full bg-border"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={progress.required}
            aria-valuenow={progress.current}
            aria-label={achievement.name}
          >
            <div
              className={cn(
                'h-full rounded-full',
                isUnlocked ? 'bg-success' : 'bg-brand',
              )}
              style={{ width: `${Math.max(2, progress.percentage)}%` }}
            />
          </div>
        </div>
      ) : null}

      <div className="mt-3 flex items-center justify-between text-xs text-text-muted">
        <span className="inline-flex items-center gap-1">
          <Zap className="h-3 w-3" aria-hidden="true" />
          {achievement.xpReward} XP
        </span>
        <span className="capitalize">{TIER_LABEL[achievement.tier]}</span>
      </div>
    </li>
  );
}
