import type { Metadata } from 'next';
import Link from 'next/link';

import { MainNav } from '@/components/layout/main-nav';
import { TutorCard } from '@/components/tutors/TutorCard';
import {
  availabilityFor,
  nextOpenSlot,
} from '@/lib/tutors/availability';
import { TUTOR_ROSTER, disclaimer } from '@/lib/tutors/roster';
import { displaySerif } from "@/lib/fonts/display";

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Tutors | Dao',
  description:
    'Six simulated Mandarin tutors with distinct correction styles, HSK bands, and weekly availability.',
};

const dateFormat = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
});

export default function TutorsPage() {
  const now = new Date();
  const dateLabel = dateFormat.format(now);

  return (
    <main className={`min-h-screen bg-background text-foreground ${displaySerif.variable}`}>
      <MainNav />
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        <header className="max-w-2xl space-y-3">
          <nav aria-label="Breadcrumb">
            <Link
              href="/dashboard"
              className="rounded-chip text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Dashboard
            </Link>
          </nav>
          <p className="text-xs font-semibold text-primary">
            Simulated tutor roster
          </p>
          <h1 className="font-display text-display">
            Six tutors, six methods
          </h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            Each tutor teaches Mandarin differently. The badges and figures
            describe how they correct, how much English they use, and how much
            support they give.
          </p>
          <p className="text-sm text-muted-foreground">
            {TUTOR_ROSTER.length} tutors · HSK 1–9 · {dateLabel}
          </p>
          <Link
            href="/tutors/review"
            className="inline-flex rounded-chip border border-border bg-card px-3 py-1.5 text-sm font-medium hover:bg-secondary"
          >
            Speaking review sheet → a human teacher
          </Link>
        </header>

        <section
          aria-labelledby="speaking-loop-heading"
          className="mt-6 rounded-panel border border-border bg-card p-4 sm:p-5"
        >
          <h2 id="speaking-loop-heading" className="text-sm font-semibold">
            Practise speaking today
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            The tutors below run scripted sessions. The speaking loop is the other
            half: four questions you answer without the line printed, and the
            app&apos;s next line depends on whether you were understood.
          </p>
          <Link
            href="/speaking"
            className="mt-3 inline-flex items-center justify-center gap-1.5 rounded-chip bg-primary px-3 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            Start the speaking loop
            <span aria-hidden="true">→</span>
          </Link>
        </section>

        <section
          aria-labelledby="disclaimer-heading"
          className="mt-6 rounded-panel border border-border bg-secondary/50 p-4 sm:p-5"
        >
          <h2 id="disclaimer-heading" className="text-sm font-semibold">
            About these tutors
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            {disclaimer}
          </p>
        </section>

        <section aria-labelledby="roster-heading" className="mt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="roster-heading" className="text-xl font-semibold">
              The roster
            </h2>
            <p className="text-sm text-muted-foreground">
              The weekly pattern is fixed.
            </p>
          </div>

          <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {TUTOR_ROSTER.map((tutor) => (
              <li key={tutor.id} className="min-w-0">
                <TutorCard
                  tutor={tutor}
                  slots={availabilityFor(tutor.id, now)}
                  nextOpen={nextOpenSlot(tutor.id, now)}
                  dateLabel={dateLabel}
                />
              </li>
            ))}
          </ul>
        </section>

        <p className="mt-8 text-xs leading-relaxed text-muted-foreground">
          Availability is simulated and repeats weekly. No real tutor, booking,
          or payment is involved.
        </p>
      </div>
    </main>
  );
}
