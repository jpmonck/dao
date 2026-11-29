"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import type { LessonScript } from "@/lib/audio/types";
import { markUnitComplete } from "@/lib/hsk/local-progress";
import { AudioLessonPlayer, type LessonPlayerEvent } from "./AudioLessonPlayer";

type SaveState = "idle" | "saving" | "saved" | "unavailable" | "signed-out" | "error";

const FLUSH_EVERY_MS = 20_000;

/**
 * Wraps the player with lesson telemetry.
 *
 * Behaviour we actually want:
 *  - Never block or interrupt audio for a network call.
 *  - Batch events and flush on a timer, on page hide, and on completion.
 *  - If the backend is unavailable (no auth, no migration), say so once and
 *    keep the lesson fully usable. Losing telemetry is acceptable; losing the
 *    lesson is not.
 */
export function LessonSessionPlayer({ script }: { script: LessonScript }) {
  const [state, setState] = useState<SaveState>("idle");
  const sessionIdRef = useRef<string | null>(null);
  const queueRef = useRef<LessonPlayerEvent[]>([]);
  const flushTimerRef = useRef<number | null>(null);
  const disabledRef = useRef(false);

  const ensureSession = useCallback(async (): Promise<string | null> => {
    if (sessionIdRef.current) return sessionIdRef.current;
    if (disabledRef.current) return null;
    try {
      const response = await fetch("/api/lessons/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ unitId: script.unitId }),
      });
      if (!response.ok) {
        // 401 means "no account", which is a normal way to use this app rather
        // than a failure: the lesson is free and progress is banked in the
        // browser. 503 is a fresh clone with no telemetry table. Neither should
        // retry on every event.
        disabledRef.current = true;
        setState(
          response.status === 503
            ? "unavailable"
            : response.status === 401
              ? "signed-out"
              : "error",
        );
        return null;
      }
      const data = (await response.json()) as { sessionId?: string };
      if (!data.sessionId) {
        disabledRef.current = true;
        setState("error");
        return null;
      }
      sessionIdRef.current = data.sessionId;
      return data.sessionId;
    } catch {
      disabledRef.current = true;
      setState("unavailable");
      return null;
    }
  }, [script.unitId]);

  const flush = useCallback(
    async (complete = false) => {
      const events = queueRef.current;
      const sessionId = sessionIdRef.current ?? (await ensureSession());
      if (!sessionId) return;
      if (events.length === 0 && !complete) return;
      queueRef.current = [];
      setState("saving");
      try {
        const response = await fetch(`/api/lessons/session/${sessionId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ events, complete }),
          keepalive: complete,
        });
        setState(response.ok ? "saved" : "error");
      } catch {
        setState("error");
      }
    },
    [ensureSession],
  );

  const handleEvent = useCallback(
    (event: LessonPlayerEvent) => {
      queueRef.current.push(event);
      if (event.type === "start") {
        void ensureSession();
      }
      if (event.type === "complete") {
        // Completion is useful even when telemetry is unavailable.
        markUnitComplete(script.unitId);
        void flush(true);
        return;
      }
      if (flushTimerRef.current === null) {
        flushTimerRef.current = window.setTimeout(() => {
          flushTimerRef.current = null;
          void flush(false);
        }, FLUSH_EVERY_MS);
      }
    },
    [ensureSession, flush],
  );

  // Flush when the tab is hidden or closed; this is the last chance to save.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void flush(false);
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      if (flushTimerRef.current !== null) window.clearTimeout(flushTimerRef.current);
    };
  }, [flush]);

  return (
    <div className="space-y-2">
      <AudioLessonPlayer script={script} onEvent={handleEvent} />
      {state === "unavailable" && (
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Progress is not being saved in this environment. The lesson works without it.
        </p>
      )}
      {state === "signed-out" && (
        <p className="text-xs text-gray-500 dark:text-gray-400">
          This lesson is free and complete without an account, and your place is
          remembered in this browser.{" "}
          <Link
            href="/auth/login"
            className="font-medium text-blue-700 underline underline-offset-4 dark:text-blue-400"
          >
            Sign in
          </Link>{" "}
          only to carry that progress to another device.
        </p>
      )}
      {state === "error" && (
        <p className="text-xs text-amber-700 dark:text-amber-400">
          Could not save progress for the last few minutes. The lesson is unaffected.
        </p>
      )}
    </div>
  );
}
