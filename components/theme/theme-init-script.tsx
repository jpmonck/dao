"use client";

import { THEME_INIT_SCRIPT } from "./theme-config";

/**
 * The blocking theme script. It must run during HTML parsing, so it is emitted
 * by the server with a real script type. During hydration React re-renders it
 * as inert text; `suppressHydrationWarning` accepts that intentional mismatch,
 * and ThemeProvider re-applies the mode in a layout effect, which also covers
 * React's dev-only Strict Mode remount.
 *
 * Pattern from node_modules/next/dist/docs/01-app/02-guides/
 * preventing-flash-before-hydration.md (Themes).
 */
export function ThemeInitScript() {
  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }}
    />
  );
}
