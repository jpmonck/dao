import type { Metadata } from "next";
import Link from "next/link";

import { MainNav } from "@/components/layout/main-nav";
import { TeacherReviewBoard } from "@/components/speaking/TeacherReviewBoard";
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: "Speaking review | Dao",
  description:
    "Hand one spoken attempt to a human teacher, export a review sheet, and record their comments back onto the same attempt. Local only.",
};

export default function TeacherReviewPage() {
  return (
    <main className={`min-h-screen bg-background text-foreground ${displaySerif.variable}`}>
      <MainNav />
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        <header className="max-w-2xl space-y-3">
          <nav aria-label="Breadcrumb">
            <Link
              href="/tutors"
              className="rounded-chip text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Tutors
            </Link>
          </nav>
          <p className="text-xs font-semibold text-primary">Human review</p>
          <h1 className="font-display text-display">Speaking review sheet</h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            A teacher friend can judge a real attempt. Pick a recorded line, send them the sheet, and
            type their comments back here so they stay attached to that line instead of disappearing
            into a chat thread.
          </p>
          <p className="text-sm text-muted-foreground">
            No account, no upload, no automatic score. The teacher is a person.
          </p>
        </header>

        <section className="mt-6" aria-label="Teacher review board">
          <TeacherReviewBoard />
        </section>

        <p className="mt-8 text-xs leading-relaxed text-muted-foreground">
          The exported sheet is a file on this device until you send it. The app does not record your
          voice; it stores the browser recogniser&apos;s transcript. The field shape is documented in{" "}
          <code className="rounded bg-muted px-1">lib/speaking/reviews.ts</code> for a future human
          golden set, but nothing is uploaded or evaluated here.
        </p>
      </div>
    </main>
  );
}
