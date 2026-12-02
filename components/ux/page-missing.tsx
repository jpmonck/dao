import Link from "next/link";

import { MainNav } from "@/components/layout/main-nav";
import { displaySerif } from "@/lib/fonts/display";

interface PageMissingProps {
  /**
   * Whether this body has to supply the chrome itself.
   *
   * `app/not-found.tsx` sits outside the group, and an unmatched URL never
   * enters a route group, so that file renders the bar, the skip link and the
   * landmark. `app/(app)/not-found.tsx` is reached when a page *inside* the
   * group calls `notFound()` (a band that does not exist, a stale unit id);
   * the group layout already provides all three, and rendering them again
   * stacked a second bar above the first and nested a `<main>` in a `<main>`.
   */
  chrome?: boolean;
}

/**
 * The 404 body, shared by the two places a missing page can be rendered.
 *
 * A mistyped address is the page a learner reaches by following a stale link,
 * so it offers the three doors they are most likely to have wanted rather than
 * an apology: today's session, the curriculum, and something to read.
 */
export function PageMissing({ chrome = false }: PageMissingProps) {
  const panel = (
    <div className="mx-auto w-full max-w-2xl px-4 py-16 sm:px-6 sm:py-24">
      <p
        aria-hidden="true"
        className={`${displaySerif.className} text-6xl leading-none text-seal`}
      >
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
  );

  if (!chrome) return panel;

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
        {panel}
      </main>
    </>
  );
}
