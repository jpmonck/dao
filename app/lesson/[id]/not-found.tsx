import Link from "next/link";

import { MainNav } from "@/components/layout/main-nav";
import { displaySerif } from "@/lib/fonts/display";

/**
 * The legacy lesson table (`lessons`) is part of the optional account system and
 * is empty on the live project, so `/lesson/<id>` cannot show a body. That is a
 * real 404, but it should not be the framework's bare "not found": the learner
 * followed a link and deserves to know where the course actually lives.
 *
 * The HSK spine (`/hsk/unit/<unitId>`) is the curriculum path, and it is free
 * and readable without an account.
 */
export default function LegacyLessonNotFound() {
  return (
    <div className={`min-h-screen bg-background ${displaySerif.variable}`}>
      <MainNav />
      <main className="container mx-auto max-w-2xl px-4 py-16">
        <p className="text-micro uppercase text-text-muted">
          Legacy lesson
        </p>
        <h1 className="mt-3 font-display text-display text-text">
          This lesson is not available.
        </h1>
        <p className="mt-4 max-w-[64ch] text-body leading-[1.625] text-text-muted">
          The lesson library behind this link is not part of the current course.
          The HSK spine is the real curriculum path: every unit is free, open to
          anonymous readers, and keeps its completion record in this browser.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            href="/hsk"
            className="rounded-sm bg-brand px-4 py-2 text-small font-semibold text-brand-contrast transition-opacity duration-[160ms] hover:opacity-90"
          >
            Browse the HSK spine
          </Link>
          <Link
            href="/today"
            className="rounded-sm border border-border px-4 py-2 text-small font-medium text-text transition-colors duration-[160ms] hover:border-text"
          >
            Start today&rsquo;s session
          </Link>
        </div>
      </main>
    </div>
  );
}
