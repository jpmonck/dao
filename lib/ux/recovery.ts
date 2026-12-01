/**
 * One honest sentence for a page that stopped.
 *
 * Three boundaries render a failure (`app/(app)/error.tsx`, `app/error.tsx`,
 * `app/global-error.tsx`), and each is a place where the true thing is easy to
 * lose. The framework's own words — "Application error: a client-side
 * exception has occurred" — tell the learner nothing and imply they caused it.
 * The causes are narrow enough to name:
 *
 * - `updated`: the tab is running JavaScript from a deployment that no longer
 *   exists, so the chunk for this page 404s. Next surfaces this as
 *   `ChunkLoadError` or a rejected dynamic import. Reloading is the only fix
 *   and it is a complete one.
 * - `stopped`: the page threw while rendering. Retrying re-renders it. Progress
 *   lives in this browser and is written per answer, so a failed render is not
 *   a failed save.
 *
 * A boundary must not promise that a save happened after the crash — it cannot
 * know. It says where progress lives, which it does know.
 */

export type Breakage = "updated" | "stopped";

export interface BreakageCopy {
  /** Announced as the h1. */
  title: string;
  body: string;
  /** The button that fixes this particular cause. */
  action: string;
}

/**
 * A stale chunk is the common cause of a page that worked an hour ago. The
 * messages differ per browser: Chrome says "Loading chunk 1234 failed",
 * WebKit says "Importing a module script failed", Firefox names the module.
 * They all wear the same shape, so the scan is a shape, not a list.
 */
const STALE_CHUNK = [
  /\bchunkloaderror\b/i,
  /loading (?:css )?chunk [\w./-]+ failed/i,
  /failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /importing a module script failed/i,
];

export function describeBreakage(error: unknown): Breakage {
  if (!error || (typeof error !== "object" && typeof error !== "string")) {
    return "stopped";
  }
  const shape = [
    error instanceof Error ? error.name : "",
    error instanceof Error ? error.message : "",
    typeof error === "string" ? error : "",
  ]
    .filter(Boolean)
    .join(" ");
  return STALE_CHUNK.some((pattern) => pattern.test(shape)) ? "updated" : "stopped";
}

export const BREAKAGE_COPY: Record<Breakage, BreakageCopy> = {
  updated: {
    title: "Dao was updated while this page was open",
    body: "This tab is running an older copy of the app, so the page it asked for no longer exists. Reloading loads the version that is deployed now. What you have practised is saved in this browser, not in the page.",
    action: "Reload",
  },
  stopped: {
    title: "This page stopped while it was loading",
    body: "Trying again re-renders it. What you have practised is saved in this browser after each answer, so it is not waiting on this page.",
    action: "Try again",
  },
};

/** Where a learner can go when the failing page will not come back. */
export const RECOVERY_LINKS: ReadonlyArray<{ href: string; label: string }> = [
  { href: "/today", label: "Today's session" },
  { href: "/hsk", label: "Curriculum" },
  { href: "/read", label: "Reading library" },
  { href: "/drills", label: "Drills" },
];
