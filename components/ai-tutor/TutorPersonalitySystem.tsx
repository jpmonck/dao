'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BookText,
  Briefcase,
  Check,
  Flame,
  GraduationCap,
  HeartHandshake,
  Landmark,
  Leaf,
  MessageSquare,
  ScrollText,
  type LucideIcon,
} from 'lucide-react';

import { useLanguage } from '@/lib/i18n/language-context';
import { cn } from '@/lib/utils';

export interface TutorPersonality {
  id: string;
  /** Translation keys; the English fields stay as a fallback. */
  name: string;
  nameKey: string;
  description: string;
  descriptionKey: string;
  /** Styled by the render site; a component so no glyph string can slip in. */
  icon: LucideIcon;
}

const PERSONALITIES: ReadonlyArray<TutorPersonality> = [
  {
    id: 'strict-professor',
    name: 'Strict Professor',
    nameKey: 'tutor.strictProfessor.name',
    description:
      'Traditional, rigorous correction with detailed explanations.',
    descriptionKey: 'tutor.strictProfessor.desc',
    icon: GraduationCap,
  },
  {
    id: 'friendly-coach',
    name: 'Friendly Coach',
    nameKey: 'tutor.friendlyCoach.name',
    description:
      'Encouraging feedback that celebrates small wins and builds confidence.',
    descriptionKey: 'tutor.friendlyCoach.desc',
    icon: HeartHandshake,
  },
  {
    id: 'patient-mentor',
    name: 'Patient Mentor',
    nameKey: 'tutor.patientMentor.name',
    description: 'Slow, simple explanations repeated without frustration.',
    descriptionKey: 'tutor.patientMentor.desc',
    icon: Leaf,
  },
  {
    id: 'energetic-buddy',
    name: 'Energetic Buddy',
    nameKey: 'tutor.energeticBuddy.name',
    description: 'Fast, playful practice with modern slang and activities.',
    descriptionKey: 'tutor.energeticBuddy.desc',
    icon: Flame,
  },
  {
    id: 'wise-elder',
    name: 'Wise Elder',
    nameKey: 'tutor.wiseElder.name',
    description: 'Language through stories, proverbs and cultural tradition.',
    descriptionKey: 'tutor.wiseElder.desc',
    icon: ScrollText,
  },
  {
    id: 'business-professional',
    name: 'Business Professional',
    nameKey: 'tutor.businessProfessional.name',
    description: 'Formal register and vocabulary for professional settings.',
    descriptionKey: 'tutor.businessProfessional.desc',
    icon: Briefcase,
  },
  {
    id: 'cultural-guide',
    name: 'Cultural Guide',
    nameKey: 'tutor.culturalGuide.name',
    description:
      'Context-rich explanations that connect language to custom.',
    descriptionKey: 'tutor.culturalGuide.desc',
    icon: Landmark,
  },
  {
    id: 'grammar-expert',
    name: 'Grammar Expert',
    nameKey: 'tutor.grammarExpert.name',
    description: 'Systematic breakdowns of sentence patterns and structure.',
    descriptionKey: 'tutor.grammarExpert.desc',
    icon: BookText,
  },
];

/**
 * A gallery of the authored correction styles, not a chat client.
 *
 * The previous version posted to a third-party model with a browser-exposed
 * key and showed a dead input when the key was absent. The real tutor surfaces
 * are `/tutors` and `/speaking`; this panel points at them instead of
 * pretending to be one.
 */
export function TutorPersonalitySystem() {
  const { t } = useLanguage();
  const [selectedId, setSelectedId] = useState(PERSONALITIES[0].id);

  const selected =
    PERSONALITIES.find((personality) => personality.id === selectedId) ??
    PERSONALITIES[0];

  const localise = (key: string, fallback: string): string => {
    const value = t(key);
    return value === key ? fallback : value;
  };

  return (
    <section aria-labelledby="tutor-heading" className="space-y-5">
      <div>
        <h2 id="tutor-heading" className="text-xl font-semibold text-text">
          {t('features.tab.tutor')}
        </h2>
        <p className="mt-1 max-w-prose text-sm leading-relaxed text-text-muted">
          {t('features.tutor.intro')}
        </p>
        <p className="mt-2 max-w-prose rounded-panel border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-warning">
          {t('features.tutor.note')}
        </p>
      </div>

      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {PERSONALITIES.map((personality) => {
          const active = personality.id === selected.id;
          return (
            <li key={personality.id}>
              <button
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedId(personality.id)}
                className={cn(
                  'w-full rounded-panel border p-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                  active
                    ? 'border-transparent bg-accent text-accent-foreground'
                    : 'border-border bg-surface text-text hover:bg-accent',
                )}
              >
                <span className="inline-flex h-6 w-6 items-center justify-center" aria-hidden="true">
                  <personality.icon className="h-5 w-5 text-current" />
                </span>
                <span className="mt-1 block text-sm font-semibold">
                  {localise(personality.nameKey, personality.name)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <div className="rounded-panel border border-border bg-surface p-5">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center" aria-hidden="true">
            <selected.icon className="h-6 w-6 text-brand" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="flex flex-wrap items-center gap-2 text-lg font-semibold text-text">
              {localise(selected.nameKey, selected.name)}
              <span className="inline-flex items-center gap-1 rounded-chip bg-success/10 px-1.5 py-0.5 text-[11px] font-medium text-success">
                <Check className="h-3 w-3" aria-hidden="true" />
                {t('features.tutor.selected')}
              </span>
            </h3>
            <p className="mt-1 text-sm leading-relaxed text-text-muted">
              {localise(selected.descriptionKey, selected.description)}
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            href="/tutors"
            className="inline-flex items-center gap-1.5 rounded-chip bg-primary px-3 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <MessageSquare className="h-4 w-4" aria-hidden="true" />
            {t('features.tutor.roster')}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <Link
            href="/speaking"
            className="inline-flex items-center gap-1.5 rounded-chip border border-border bg-surface px-3 py-2 text-sm font-medium text-text transition-colors hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            {t('features.tutor.speaking')}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <Link
            href="/tutors/review"
            className="inline-flex items-center gap-1.5 rounded-chip border border-border bg-surface px-3 py-2 text-sm font-medium text-text transition-colors hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            {t('features.tutor.review')}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
