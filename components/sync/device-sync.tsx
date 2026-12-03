"use client";

import { useEffect, useRef } from "react";

import { readEvidence, recordEvidence } from "@/lib/atlas/evidence";
import { PRACTICE_LOG_KEY, parsePracticeLog, readPracticeLog } from "@/lib/drills/local-log";
import { readLocalReviewCards, writeLocalReviewCards } from "@/lib/review/local";
import { createOptionalClient } from "@/lib/supabase/client";
import {
  attemptFromRow,
  buildFlushPayload,
  buildSyncPayload,
  evidenceToPull,
  mergeAttempts,
  mergeCards,
  syncSignature,
  type AttemptPush,
  type CardPull,
  type EvidencePush,
  type SyncPayload,
} from "@/lib/sync/merge";
import { parseAttemptPush, parseCardPull } from "@/lib/sync/validate";

/**
 * Write the merged log back, and only when something was actually added.
 *
 * `recordPracticeAttempt` is not used: it appends one row at a time and would
 * re-read and re-write the store once per row. Going through the same
 * `parsePracticeLog` the app reads with means a row this module cannot validate
 * never reaches storage.
 */
function writePracticeLog(log: readonly unknown[]): void {
  try {
    const raw = JSON.stringify(log);
    const clean = parsePracticeLog(raw);
    window.localStorage.setItem(PRACTICE_LOG_KEY, JSON.stringify(clean));
  } catch {
    // Blocked storage or a full quota: the browser still holds the rest.
  }
}

/** The payload as it stands right now, read fresh from the browser stores. */
function currentPayload(): SyncPayload {
  return buildSyncPayload(readEvidence(), readLocalReviewCards(), readPracticeLog());
}

/**
 * The payload a tab-close may carry: everything that cannot be rebuilt, and only
 * the cards touched since the last push. See `buildFlushPayload` for why the full
 * deck cannot go in a `keepalive` request.
 */
function flushPayload(since: Date | null): SyncPayload {
  return buildFlushPayload(readEvidence(), readLocalReviewCards(), readPracticeLog(), since);
}

/**
 * Carries progress between devices, and renders nothing.
 *
 * Accounts exist for exactly one reason — the browser store is the record, and a
 * second device should not start from zero. So this runs when there is a session,
 * and does two things in this order:
 *
 *  1. Push: what this browser has, which the server may not.
 *  2. Pull: what the server has, which this browser may not — milestones, the
 *     review deck (where the scheduling lives) and the practice log (where the
 *     drill history lives).
 *
 * Push before pull on purpose. A learner who answered cards offline and then
 * opened a new device should not have the new device's stale copy read back into
 * the phone first; sending first means the pull can only add what the browser has
 * not seen (`evidenceToPull` refuses anything older than what is already here).
 *
 * It also listens for sign-in rather than only checking once on mount: signing in
 * happens inside a form on `/auth/login`, and the destination page may mount
 * before the session cookie is readable by this component. A learner who signs in
 * and stays put must still be carried.
 *
 * ## Why there is a second push
 *
 * This component mounts once per document, because the route group that owns it
 * does not remount on client navigation. A single sync on mount therefore means a
 * learner who signs in and then studies for an hour — lesson, drills, review, all
 * client-side — never pushes any of it; the work stays on the device until the
 * tab is reloaded, which may be never. The room where that hurts most is exactly
 * the one this feature exists for: closing a laptop and opening a phone.
 *
 * So the same push also runs when the document is about to be hidden or unloaded,
 * which is the only reliable moment a browser offers before a tab goes away. It is
 * skipped when the payload is byte-identical to the one already confirmed written,
 * so switching tabs costs nothing when nothing was learned.
 *
 * Everything is best-effort. A failed sync is not a failed lesson: the browser
 * still holds the work, the next event or page load retries, and no surface
 * claims otherwise.
 */

const ENDPOINT = "/api/sync";

export function DeviceSync() {
  // Per document, per user. Navigation inside the app must not re-fire a sync,
  // and a different account signing in on the same tab must.
  const syncedFor = useRef<string | null>(null);
  const running = useRef(false);
  /** The flush-shaped payload last confirmed written, so an idle tab-flip is free. */
  const confirmed = useRef<string | null>(null);
  /** When the last confirmed push happened: the window a flush sends cards for. */
  const confirmedAt = useRef<Date | null>(null);

  useEffect(() => {
    const supabase = createOptionalClient();
    if (!supabase) return;

    let cancelled = false;

    async function post(payload: SyncPayload, keepalive: boolean): Promise<boolean> {
      const response = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        cache: "no-store",
        ...(keepalive ? { keepalive: true } : {}),
      });
      // 401 means the session ended between the check and the request, which is
      // a normal state rather than a failure to report.
      if (!response.ok) return false;
      // A 200 can still carry `unavailable`: a table this deployment has not
      // migrated yet. That is not this device's failure, and the pull must still
      // run — it is the half that repairs the other device.
      return true;
    }

    /** Push, then fold in everything the server knows that this browser does not. */
    async function syncFor(userId: string) {
      if (cancelled || running.current || syncedFor.current === userId) return;
      running.current = true;
      try {
        const sent = new Date();
        if (!(await post(currentPayload(), false))) return;
        confirmed.current = syncSignature(flushPayload(sent));
        confirmedAt.current = sent;

        const pulled = await fetch(ENDPOINT, { method: "GET", cache: "no-store" });
        if (!pulled.ok) return;

        const body = (await pulled.json()) as {
          evidence?: unknown;
          cards?: unknown;
          attempts?: unknown;
        };
        if (!Array.isArray(body.evidence)) return;

        // Re-read the store rather than reusing the array sent above: a drill in
        // another tab may have written a record since.
        const additions = evidenceToPull(readEvidence(), body.evidence as EvidencePush[]);
        for (const addition of additions) {
          recordEvidence({
            milestoneId: addition.milestoneId,
            status: addition.status,
            source: addition.source,
            measurement: addition.measurement,
            at: addition.measuredAt,
          });
        }

        // Cards are the other half. Evidence says what was demonstrated; the deck
        // says what is due, and a device that loses it re-asks words the learner
        // already knows. A malformed row is dropped rather than written, because
        // a card with the wrong hanzi would teach the wrong word.
        if (Array.isArray(body.cards)) {
          const remote: CardPull[] = [];
          for (const entry of body.cards) {
            const parsed = parseCardPull(entry);
            if (parsed) remote.push(parsed);
          }
          const merged = mergeCards(readLocalReviewCards(), remote);
          if (merged.added > 0 || merged.updated > 0) writeLocalReviewCards(merged.cards);
        }

        // The practice log is the third half. It is what aims tomorrow's tones
        // and what most milestones actually read, so a device that arrives with
        // milestones and a deck but an empty log is shown a beginner's plan.
        if (Array.isArray(body.attempts)) {
          const remote: AttemptPush[] = [];
          for (const entry of body.attempts) {
            const parsed = parseAttemptPush(entry);
            if (parsed) remote.push(parsed);
          }
          if (remote.length > 0) {
            const merged = mergeAttempts(readPracticeLog(), remote.map(attemptFromRow));
            if (merged.added > 0) writePracticeLog(merged.log);
          }
        }

        // Only after a successful round trip is this user considered carried, so
        // a transient failure is retried on the next event instead of skipped.
        syncedFor.current = userId;
      } catch {
        // Offline, paused project, blocked storage. Retried on the next load.
      } finally {
        running.current = false;
      }
    }

    /**
     * The flush. Never pulls: the document may be gone before a response arrives,
     * and nothing the server holds is needed to keep working.
     */
    function flush() {
      if (!syncedFor.current) return;
      const payload = flushPayload(confirmedAt.current);
      const signature = syncSignature(payload);
      if (signature === confirmed.current) return;
      void post(payload, true)
        .then((ok) => {
          if (!ok) return;
          confirmed.current = signature;
          confirmedAt.current = new Date();
        })
        .catch(() => {
          // A closing tab cannot report anything; the next load retries.
        });
    }

    function onVisibility() {
      if (document.visibilityState === "hidden") flush();
    }

    void (async () => {
      try {
        const { data } = await supabase.auth.getUser();
        if (data?.user) await syncFor(data.user.id);
      } catch {
        // No session is the ordinary case.
      }
    })();

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const userId = session?.user?.id;
      if (userId) void syncFor(userId);
      else {
        syncedFor.current = null;
        // A different account must not inherit the previous one's signature.
        confirmed.current = null;
        confirmedAt.current = null;
      }
    });

    document.addEventListener("visibilitychange", onVisibility);
    // `pagehide` is the pair to `visibilitychange` for the cases where a tab is
    // closed or navigated away from without a visibility change: Safari and a
    // hard close both fire it, and neither fires `unload` reliably.
    window.addEventListener("pagehide", flush);

    return () => {
      cancelled = true;
      data.subscription.unsubscribe();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
    };
  }, []);

  return null;
}
