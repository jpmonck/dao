# Backlog

Issues that are agreed, scoped, and deliberately not in the current change. Each
entry is written so it can be pasted straight into GitHub as an issue.

---

## Dark mode (light + dark theme)

**Issue:** [#1](https://github.com/jpmonck/dao/issues/1)

**Labels:** `area/ui`, `type/feature`, `size/m`

**Why:** `next-themes` is already a dependency and `components/theme-provider.tsx`
already exists, but nothing renders it and `app/globals.css` defines only light
values. Users on a dark OS get a white page, and evening study is the main use
case for a language app.

**Scope**

1. Add dark values for every token in the `@theme inline` block of
   `app/globals.css` (`background`, `foreground`, `card`, `popover`, `primary`,
   `secondary`, `muted`, `accent`, `destructive`, `border`, `input`, `ring`).
2. Wrap the tree in `ThemeProvider` from `components/theme-provider.tsx` in
   `app/layout.tsx` with `attribute="class"`, `defaultTheme="system"`,
   `enableSystem`, and `disableTransitionOnChange`.
3. Add a three-way toggle (light / dark / system) to the nav's user menu, with
   an accessible label and an icon per state. It must not flash the wrong theme
   on first paint, so set `suppressHydrationWarning` on `<html>` and do not read
   the theme during SSR.
4. Update `viewport.themeColor` so mobile browser chrome matches both themes
   (use a `prefers-color-scheme` media pair rather than one fixed colour).
5. Audit every hard-coded colour. Known offenders:
   - `app/characters/[char]/page.tsx` uses `emerald`/`amber` palette classes for
     the cue-reliability panels. These need `dark:` variants or token-based
     equivalents, otherwise the "good cue" panel becomes unreadable in dark mode.
   - Any `bg-white`, `text-black`, `bg-slate-*` outside the token system.
6. Add a test or lint check that fails when a `@theme` colour token has no dark
   counterpart, so tokens cannot drift again.
7. Verify contrast meets WCAG AA (4.5:1 body text) in both themes, and that
   Chinese glyphs at 11px stay legible on dark backgrounds.

**Acceptance criteria**

- Toggling light/dark/system persists across reloads and applies before first
  paint (no flash).
- No page has unreadable text in either theme; every token has both values.
- The choice follows OS changes when set to "system".
- Screenshots of `/characters`, `/characters/花`, `/hsk`, and `/placement` in both
  themes are attached to the PR.

**Out of scope:** per-page themes, high-contrast mode, custom accent colours.
