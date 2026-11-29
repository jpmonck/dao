import Link from 'next/link';

import { AvailabilityStrip } from './AvailabilityStrip';
import type { Availability } from '@/lib/tutors/availability';
import type { Tutor } from '@/lib/tutors/roster';

const CORRECTION_LABEL: Record<Tutor['correctionStyle'], string> = {
  inline: 'In-line',
  delayed: 'After the exchange',
  never: 'Never',
};

const SCAFFOLDING_LABEL: Record<Tutor['scaffolding'], string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

interface TutorCardProps {
  tutor: Tutor;
  slots: Availability[];
  nextOpen: Date | null;
  dateLabel: string;
}

export function TutorCard({
  tutor,
  slots,
  nextOpen,
  dateLabel,
}: TutorCardProps) {
  const titleId = `${tutor.id}-name`;
  const noteId = `${tutor.id}-note`;

  const avatarStyle = {
    backgroundColor: `hsl(${tutor.avatar.hue}, 65%, 93%)`,
    borderColor: `hsl(${tutor.avatar.hue}, 45%, 72%)`,
    color: `hsl(${tutor.avatar.hue}, 55%, 26%)`,
  };

  return (
    <article
      aria-labelledby={titleId}
      className="flex h-full flex-col gap-3 rounded-panel border border-border bg-card p-4 text-card-foreground sm:p-5"
    >
      <header className="flex items-start gap-3">
        <span
          aria-hidden="true"
          style={avatarStyle}
          className="flex size-11 shrink-0 items-center justify-center rounded-full border text-base font-semibold"
        >
          {tutor.avatar.initial}
        </span>
        <div className="min-w-0">
          <h2
            id={titleId}
            className="text-lg font-semibold leading-tight"
          >
            <span lang="zh-Hans">{tutor.name.hanzi}</span>{' '}
            <span className="text-sm font-normal text-muted-foreground">
              {tutor.name.pinyin}
            </span>
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {tutor.displayName} · from {tutor.city}, {tutor.region}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {tutor.register}
          </p>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
          {tutor.method.label}
        </span>
        <span className="rounded-full border border-border bg-secondary px-2 py-0.5 text-[11px] text-secondary-foreground">
          {tutor.band.label}
        </span>
      </div>

      <p className="text-sm leading-relaxed text-muted-foreground">
        {tutor.method.detail}
      </p>

      <p className="text-xs leading-relaxed">
        <span className="font-medium text-foreground">Traits:</span>{' '}
        {tutor.traits.join(', ')}.
      </p>

      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
        <div>
          <dt className="text-muted-foreground">Correction</dt>
          <dd>{CORRECTION_LABEL[tutor.correctionStyle]}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">English</dt>
          <dd className="tabular-nums">
            {Math.round(tutor.englishRatio * 100)}%
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Pace</dt>
          <dd className="tabular-nums">{tutor.speechRate}×</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Scaffolding</dt>
          <dd>{SCAFFOLDING_LABEL[tutor.scaffolding]}</dd>
        </div>
      </dl>

      <p className="text-sm leading-relaxed text-muted-foreground">
        <span className="sr-only">Speech habits: </span>
        {tutor.speechHabits}
      </p>

      <figure className="rounded-chip border border-border bg-secondary/60 p-3">
        <blockquote
          lang="zh-Hans"
          className="text-base font-medium leading-snug"
        >
          {tutor.signature.hanzi}
        </blockquote>
        <figcaption className="mt-1 space-y-0.5 text-xs leading-relaxed text-muted-foreground">
          <span className="block">{tutor.signature.pinyin}</span>
          <span className="block">{tutor.signature.gloss}</span>
        </figcaption>
      </figure>

      <div className="mt-auto border-t border-border pt-3">
        <AvailabilityStrip
          tutorName={tutor.displayName}
          dateLabel={dateLabel}
          slots={slots}
          nextOpen={nextOpen}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Link
          href={`/tutors/${tutor.id}/session`}
          className="inline-flex items-center justify-center gap-1.5 rounded-chip bg-primary px-3 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          Start a session
          <span aria-hidden="true">→</span>
        </Link>
        <p id={noteId} className="text-[11px] leading-snug text-muted-foreground">
          Scripted from your current unit. No booking, no payment.
        </p>
      </div>
    </article>
  );
}
