import { MainNav } from "@/components/layout/main-nav";

/**
 * The learner surface, and its one navigation bar.
 *
 * A route group (`(app)`) does not appear in the URL, so this move changed no
 * address. What it changed is who owns the bar: it used to be rendered by each
 * page, which meant a new page could ship without one — `/hsk` did exactly
 * that, and a learner arriving at the curriculum had no way back out. Rendering
 * it here makes the nav a property of the surface rather than a thing each page
 * has to remember, so a page added to this group cannot forget it.
 *
 * Not in this group, deliberately:
 *
 * - `app/page.tsx` is the landing page and owns a full-bleed `<nav>` of its own;
 *   a second bar would double the chrome.
 * - `app/auth/**` is a focus mode with no chrome at all.
 * - `app/api/**` is not pages.
 *
 * `lib/build/discoverability.test.ts` holds the line: a learner page outside
 * this group fails the build.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <MainNav />
      {children}
    </>
  );
}
