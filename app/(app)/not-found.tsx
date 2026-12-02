import type { Metadata } from "next";

import { PageMissing } from "@/components/ux/page-missing";

export const metadata: Metadata = {
  title: "Page not found",
  description: "That address does not exist. Every lesson is still one tap away.",
};

/**
 * The 404 for a page that exists in the route tree but has nothing to show:
 * a band that is not taught (`/hsk/9`), a unit id that was renamed, a reading
 * that was withdrawn.
 *
 * No chrome, deliberately. This renders inside `app/(app)/layout.tsx`, which
 * already draws the navigation bar, the skip link and the `main` landmark.
 * Without this file Next fell through to `app/not-found.tsx`, whose own bar
 * stacked a second navigation above the first and nested `<main>` inside
 * `<main>` — the page looked broken in exactly the way a 404 must not.
 */
export default function AppNotFound() {
  return <PageMissing />;
}
