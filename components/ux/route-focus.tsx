"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * Where the cursor goes after a page change.
 *
 * The App Router swaps the document without a reload, so the browser's own
 * behaviour — start at the top, focus the new document, announce the title —
 * never happens. Focus is left on the link that was clicked; that element is
 * then removed from the DOM, focus falls to `<body>`, and a screen reader has
 * nothing to read. Keyboard users tab from the top of the bar again, and the
 * live region that says "page loaded" never fires.
 *
 * Moving focus to the `<main>` landmark is the established answer: the reading
 * position is announced by its landmark name, the skip link and the tab order
 * agree with what is on screen, and the page scrolls to the top the way a new
 * document would.
 *
 * Three cases are deliberately left alone:
 *
 * - the first render, because nothing has been navigated to yet;
 * - a same-page hash (`#main-content`, a heading anchor), where the browser is
 *   already moving focus and doing it again would fight it;
 * - a route that is the same path, which is a re-render, not a navigation.
 */
export function RouteFocus() {
  const pathname = usePathname();
  const previous = useRef<string | null>(null);

  useEffect(() => {
    const last = previous.current;
    previous.current = pathname;
    if (last === null || last === pathname) return;
    if (window.location.hash) return;

    const main = document.getElementById("main-content");
    if (!main) return;

    // `preventScroll` first, then an explicit scroll, so browsers that animate
    // `scroll-behavior` do not glide the page while focus lands.
    main.focus({ preventScroll: true });
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [pathname]);

  return null;
}
