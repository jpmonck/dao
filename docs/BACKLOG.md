# Backlog

Issues that are agreed, scoped, and deliberately not in the current change. Each
entry is written so it can be pasted straight into GitHub as an issue.

**No open items.** The last one shipped; its entry is kept below so the reasoning
is not lost.

---

## ~~Dark mode (light + dark theme)~~ — shipped

**Issue:** [#1](https://github.com/jpmonck/dao/issues/1) · **closed 2026-12-02**

This entry said "nothing renders it and `app/globals.css` defines only light
values", which was true when it was written and was not true by the time it was
read. What actually shipped differs from the plan below in one useful way: themes
are chosen with a third **low-sensory** mode rather than only light/dark, because
that request arrived later and belongs in the same control.

- `components/theme/theme-config.ts` holds the modes (`light`, `dark`,
  `low-sensory`), the `dao.theme.v1` key, and a dependency-free
  `THEME_INIT_SCRIPT` that sets `html[data-mode]` in `<head>` before first paint.
- `components/theme/theme-provider.tsx` follows `prefers-color-scheme` until the
  learner makes an explicit choice, then stops following it.
- `styles/theme.css` carries both token sets; `low-sensory` is a custom variant
  that stills motion and flattens contrast rather than merely dimming it.
- `components/theme/theme-toggle.tsx` is the accessible three-way control.

The original scope is preserved below because its acceptance criteria — no
unreadable text in either theme, no first-paint flash, OS changes followed when
unset — are what the shipped version was checked against.

**Original scope**

1. Add dark values for every token in the `@theme inline` block of
   `app/globals.css` (`background`, `foreground`, `card`, `popover`, `primary`,
   `secondary`, `muted`, `accent`, `destructive`, `border`, `input`, `ring`).
2. Wrap the tree in the theme provider in `app/layout.tsx` with
   `defaultTheme="system"` and `enableSystem`, so the OS is followed by default.
3. Add a three-way toggle to the nav's user menu, with an accessible label and an
   icon per state. It must not flash the wrong theme on first paint, so set the
   attribute from a blocking head script and never read the theme during SSR.
4. Update `viewport.themeColor` so mobile browser chrome matches both themes.
5. Audit every hard-coded colour, including the `emerald`/`amber` palette classes
   in `app/characters/[char]/page.tsx`, which need token equivalents to stay
   legible on a dark background.
6. Verify contrast meets WCAG AA (4.5:1 body text) in both themes, and that
   Chinese glyphs at 11px stay legible on dark backgrounds.

**Out of scope:** per-page themes, high-contrast mode, custom accent colours.
