"use client";

import { PageFailure } from "@/components/ux/page-failure";

/**
 * The boundary for failures in `app/(app)/layout.tsx` itself.
 *
 * A boundary does not catch errors thrown by its own segment's layout, so this
 * file — one level above the group — is what stands between a broken layout and
 * a bare error screen. It renders in the root layout, which has no bar, so it
 * asks for the chrome: skip link, navigation, and a main landmark, the same
 * three a learner gets on every other page.
 */
export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <PageFailure error={error} reset={reset} chrome />;
}
