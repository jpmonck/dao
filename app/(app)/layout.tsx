import { MainNav } from "@/components/layout/main-nav";
import { DeviceSync } from "@/components/sync/device-sync";
import { RouteFocus } from "@/components/ux/route-focus";

/**
 * The learner surface: one navigation bar, one main landmark.
 *
 * A route group (`(app)`) does not appear in the URL, so this move changed no
 * address. What it changed is who owns the bar: it used to be rendered by each
 * page, which meant a new page could ship without one — `/hsk` did exactly
 * that, and a learner arriving at the curriculum had no way back out. Rendering
 * it here makes the nav a property of the surface rather than a thing each page
 * has to remember, so a page added to this group cannot forget it.
 *
 * The main landmark moved here for the same reason. Fifty-two pages carried
 * `<main>` and seven did not, so the same document structure depended on which
 * page you were on; a screen reader's "main landmark" jump landed nowhere on
 * settings. Pages now return plain blocks and the group owns the landmark.
 *
 * The skip link is the keyboard counterpart: the bar has a dozen destinations,
 * and without it every page visit starts with a dozen tabs before the content.
 *
 * Not in this group, deliberately:
 *
 * - `app/page.tsx` is the landing page and owns a full-bleed `<nav>` of its own;
 *   a second bar would double the chrome.
 * - `app/auth/**` is a focus mode with no chrome at all.
 * - `app/api/**` is not pages.
 *
 * `lib/build/discoverability.test.ts` holds the line: a learner page outside
 * this group fails the build, and so does a second `<main>`.
 *
 * `DeviceSync` renders nothing. It is here because the layout is the one place
 * that mounts once per document, and carrying a learner's progress to a second
 * device should not depend on which page they happened to land on.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <a
        href="#main-content"
        className="sr-only rounded-chip bg-surface px-4 py-2 text-text shadow-panel focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50"
      >
        Skip to content
      </a>
      <MainNav />
      <DeviceSync />
      <RouteFocus />
      <main id="main-content" tabIndex={-1} className="outline-none">
        {children}
      </main>
    </>
  );
}
