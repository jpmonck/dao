"use client";

import { PageFailure } from "@/components/ux/page-failure";

/**
 * The boundary for every learner page.
 *
 * It renders *inside* `app/(app)/layout.tsx`, so the bar and the main landmark
 * survive the failure and the learner can leave. Nothing here renders a
 * `<main>` of its own: a second landmark makes "skip to content" ambiguous, and
 * `lib/build/discoverability.test.ts` fails the build for it.
 */
export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <PageFailure error={error} reset={reset} />;
}
