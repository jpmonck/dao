"use client";

import Link from "next/link";
import { useEffect } from "react";

import { MainNav } from "@/components/layout/main-nav";
import { displaySerif } from "@/lib/fonts/display";
import {
  BREAKAGE_COPY,
  RECOVERY_LINKS,
  describeBreakage,
} from "@/lib/ux/recovery";

interface PageFailureProps {
  error: Error & { digest?: string };
  reset: () => void;
  /**
   * Boundaries inside `app/(app)/` are still wrapped by the group layout, which
   * owns the bar and the main landmark; rendering them again would nest
   * landmarks. The two boundaries outside the group (`app/error.tsx`) sit in
   * the root layout, which has neither, so they render their own — exactly like
   * `app/not-found.tsx`.
   */
  chrome?: boolean;
}

/**
 * A page that stopped is a learner standing in a dead end. This is the only
 * place in the app that can be rendered while the app itself is broken, so it
 * depends on nothing but React, the copy module, and the bar.
 *
 * Two causes, two actions: a stale chunk (the tab is running a deployment that
 * no longer exists) is fixed by reloading and only by reloading; a render that
 * threw is fixed by `reset()`, which re-mounts the segment. Offering the wrong
 * one makes the button look broken too.
 */
export function PageFailure({ error, reset, chrome = false }: PageFailureProps) {
  const breakage = describeBreakage(error);
  const copy = BREAKAGE_COPY[breakage];
  const [first, ...rest] = RECOVERY_LINKS;

  useEffect(() => {
    // The digest is the only handle the server log has on this render. Keep the
    // console line short and leave the object out of JSX.
    console.error(
      `[dao] page failed (${breakage})${error.digest ? ` digest=${error.digest}` : ""}`,
      error,
    );
  }, [breakage, error]);

  useEffect(() => {
    /*
     * A server error answers with Next's own shell: `<html id="__next_error__">`
     * with no `lang`. This component cannot replace the document element the
     * way `app/global-error.tsx` does, so the English sentence it renders is
     * read aloud in whatever language the learner's screen reader defaults to.
     * Declare it once the boundary is on screen.
     */
    const html = document.documentElement;
    if (!html.getAttribute("lang")) html.setAttribute("lang", "en");
  }, []);

  const panel = (
    <div
      role="alert"
      className="mx-auto w-full max-w-2xl px-4 py-16 sm:px-6 sm:py-24"
    >
      <p
        aria-hidden="true"
        className={`${displaySerif.className} text-6xl leading-none text-seal`}
      >
        道
      </p>
      <h1 className="mt-6 text-2xl font-semibold text-text">{copy.title}</h1>
      <p className="mt-2 text-sm leading-relaxed text-text-muted">{copy.body}</p>

      <div className="mt-6 flex flex-wrap items-center gap-2 text-sm">
        <button
          type="button"
          onClick={() => {
            if (breakage === "updated") window.location.reload();
            else reset();
          }}
          className="rounded-chip bg-primary px-3 py-1.5 font-medium text-primary-foreground"
        >
          {copy.action}
        </button>
        {first ? (
          <Link
            href={first.href}
            className="rounded-chip border border-border px-3 py-1.5 font-medium text-text"
          >
            {first.label}
          </Link>
        ) : null}
      </div>

      <p className="mt-6 text-sm leading-relaxed text-text-muted">
        If it keeps happening, the rest of the app is still open:
      </p>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {rest.map((link) => (
          <li key={link.href}>
            <Link href={link.href} className="text-brand underline-offset-4 hover:underline">
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );

  if (!chrome) return panel;

  return (
    <>
      <a
        href="#main-content"
        className="sr-only rounded-chip bg-surface px-4 py-2 text-text shadow-panel focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50"
      >
        Skip to content
      </a>
      <MainNav />
      <main id="main-content" tabIndex={-1} className="outline-none">
        {panel}
      </main>
    </>
  );
}
