import type { Metadata } from "next";
import Link from "next/link";

import { MainNav } from "@/components/layout/main-nav";

export const metadata: Metadata = {
  title: "Page not found | Dao",
  description: "That address does not exist. Every lesson is still one tap away.",
};

/**
 * A mistyped address used to fall through to Next's built-in 404: no bar, no
 * `<main>`, no way back except the browser's button. The audit found it in the
 * mobile pass, where the page had a landmark violation and nowhere to go.
 *
 * This lives outside the `(app)` group — an unmatched URL never enters a route
 * group — so it renders the bar and the landmark itself. `not-found.tsx` is not
 * a `page.tsx`, so the group scan in `lib/build/discoverability.test.ts` does
 * not see it by default; that test names this file explicitly instead.
 */
export default function NotFound() {
  return (
    <>
      <a
        href="#main-content"
        className="sr-only rounded-chip bg-surface px-4 py-2 text-text shadow-panel focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50"
      >
        Skip to content
      </a>
      <MainNav />
      <main id="main-content" tabIndex={-1} className="outline-none">
        <div className="mx-auto w-full max-w-2xl px-4 py-16 sm:px-6 sm:py-24">
          <p aria-hidden="true" className="font-display text-6xl leading-none text-seal">
            道
          </p>
          <h1 className="mt-6 text-2xl font-semibold text-text">
            This address does not exist
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-text-muted">
            A link may be out of date, or the address may have a typo. Nothing is
            lost: everything you have practised is saved in this browser, and the
            free lessons are still one tap away.
          </p>
          <div className="mt-6 flex flex-wrap gap-2 text-sm">
            <Link
              href="/today"
              className="rounded-chip bg-primary px-3 py-1.5 font-medium text-primary-foreground"
            >
              Today&rsquo;s session
            </Link>
            <Link
              href="/hsk"
              className="rounded-chip border border-border px-3 py-1.5 font-medium text-text"
            >
              Curriculum
            </Link>
            <Link
              href="/read"
              className="rounded-chip border border-border px-3 py-1.5 font-medium text-text"
            >
              Reading library
            </Link>
            <Link
              href="/drills"
              className="rounded-chip border border-border px-3 py-1.5 font-medium text-text"
            >
              Drills
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}
