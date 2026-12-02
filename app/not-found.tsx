import type { Metadata } from "next";

import { PageMissing } from "@/components/ux/page-missing";

export const metadata: Metadata = {
  title: "Page not found",
  description: "That address does not exist. Every lesson is still one tap away.",
};

/**
 * The 404 for an unmatched address.
 *
 * An unmatched URL never enters the `(app)` route group, so nothing else
 * renders a bar, a skip link or a landmark here; this file asks the shared body
 * for the chrome. Next's built-in not-found was what a mistyped address used to
 * get, with no way back except the browser's button.
 *
 * Pages *inside* the group that call `notFound()` are handled by
 * `app/(app)/not-found.tsx`, which passes no chrome because the group layout
 * already owns all three.
 */
export default function NotFound() {
  return <PageMissing chrome />;
}
