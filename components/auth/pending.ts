"use client";

import { useEffect, useState } from "react";

/**
 * What a submit button says while the account service is thinking.
 *
 * A paused Supabase project boots Postgres and GoTrue on the first request:
 * the warm round trip is ~50 ms, but that first one takes tens of seconds.
 * During that window the old button simply stayed greyed out, which reads as a
 * dead control and invites a second click — and two concurrent sign-ups against
 * a cold project is how a learner ends up with two competing attempts.
 *
 * So the pending state is real: the button is disabled and labelled with the
 * work, and only after `SLOW_HINT_MS` does a second line say the wait is the
 * project waking up. The hint is deliberately late — showing it immediately
 * would make every normal 50 ms login feel sluggish.
 *
 * Nothing here reads a clock during render. The elapsed time starts at 0 for
 * the server render and the first client render, and is only advanced by an
 * effect after a submit is actually in flight.
 */

export type AuthMode = "login" | "sign-up" | "reset";

/** How long a submit may take before the page admits it is waiting. */
export const SLOW_HINT_MS = 4000;

/** The button label while the request is in flight. */
export function pendingLabel(mode: AuthMode): string {
  switch (mode) {
    case "login":
      return "Signing you in…";
    case "sign-up":
      return "Creating your account…";
    case "reset":
      return "Saving your new password…";
  }
}

/** The line that appears only once the wait is clearly longer than normal. */
export const SLOW_HINT =
  "This can take a moment while the account service wakes up. Keep this tab open — it will finish on its own.";

/**
 * Is the request still pending, and has it been long enough to say so?
 *
 * Pure and clock-free so it can be unit tested: the caller supplies the
 * elapsed milliseconds, the hook below measures them.
 */
export function slowHintVisible(
  pending: boolean,
  elapsedMs: number,
  thresholdMs: number = SLOW_HINT_MS,
): boolean {
  return pending && elapsedMs >= thresholdMs;
}

/** The text for the polite live region under the submit button. */
export function pendingStatus(
  pending: boolean,
  elapsedMs: number,
  mode: AuthMode,
  thresholdMs: number = SLOW_HINT_MS,
): string {
  if (!pending) return "";
  return slowHintVisible(pending, elapsedMs, thresholdMs)
    ? SLOW_HINT
    : pendingLabel(mode);
}

/**
 * Track how long a request has been in flight.
 *
 * Starts at 0 in every renderer, so server and client markup agree; the timer
 * exists only after mount and only while `pending` is true.
 */
export function usePendingStatus(pending: boolean, mode: AuthMode): string {
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    if (!pending) {
      setElapsedMs(0);
      return;
    }

    const startedAt = Date.now();
    const timer = setInterval(() => {
      setElapsedMs(Date.now() - startedAt);
    }, 500);

    return () => clearInterval(timer);
  }, [pending]);

  return pendingStatus(pending, elapsedMs, mode);
}
