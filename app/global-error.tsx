"use client";

import { BREAKAGE_COPY, describeBreakage } from "@/lib/ux/recovery";

/**
 * The last boundary: a failure in the root layout replaces it, which means the
 * stylesheet, the fonts, the theme provider and the navigation bar are all
 * gone. This file cannot assume any of them, so it carries its own palette and
 * layout inline. It is the only surface that is allowed to look different from
 * the rest of Dao, and it must still be readable, honest, and offer a way back.
 *
 * Next requires exactly one `<html>` and `<body>` here.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const breakage = describeBreakage(error);
  const copy = BREAKAGE_COPY[breakage];

  return (
    <html lang="en">
      <body style={{ margin: 0 }}>
        <style>{`
          :root { color-scheme: light dark; }
          .dao-global {
            --paper: #faf7f2; --ink: #14181c; --muted: #5c6672;
            --rule: #e7e0d6; --jade: #1d4e43; --seal: #b23a2e;
            min-height: 100vh; background: var(--paper); color: var(--ink);
            font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
            display: flex; align-items: center;
          }
          @media (prefers-color-scheme: dark) {
            .dao-global {
              --paper: #0b0f14; --ink: #e8eae6; --muted: #9aa3a9;
              --rule: #232b33; --jade: #7fb3a4; --seal: #e8735f;
            }
          }
          .dao-global__panel {
            margin: 0 auto; max-width: 34rem; padding: 4rem 1.5rem;
          }
          .dao-global__mark {
            font-family: "Songti SC", "Noto Serif CJK SC", serif;
            font-size: 4rem; line-height: 1; color: var(--seal); margin: 0;
          }
          .dao-global h1 {
            font-size: 1.5rem; line-height: 1.25; margin: 1.5rem 0 0;
          }
          .dao-global p {
            font-size: 0.9375rem; line-height: 1.65; color: var(--muted);
            margin: 0.75rem 0 0;
          }
          .dao-global__actions {
            display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 1.75rem;
          }
          .dao-global button, .dao-global a {
            font: inherit; font-size: 0.875rem; font-weight: 500;
            padding: 0.5rem 0.875rem; border-radius: 0.5rem;
            text-decoration: none; cursor: pointer;
          }
          .dao-global button {
            background: var(--jade); color: var(--paper); border: 0;
          }
          .dao-global a {
            color: var(--ink); border: 1px solid var(--rule);
          }
        `}</style>
        <div className="dao-global">
          <main className="dao-global__panel">
            <p className="dao-global__mark" aria-hidden="true">
              道
            </p>
            <h1>{copy.title}</h1>
            <p>{copy.body}</p>
            <p>
              This screen is the app&rsquo;s last fallback: the page you asked
              for could not keep the header. Everything you have practised is
              still in this browser.
            </p>
            <div className="dao-global__actions">
              <button
                type="button"
                onClick={() => {
                  if (breakage === "updated") window.location.reload();
                  else reset();
                }}
              >
                {copy.action}
              </button>
              <a href="/today">Today&rsquo;s session</a>
            </div>
          </main>
        </div>
      </body>
    </html>
  );
}
