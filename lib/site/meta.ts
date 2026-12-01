/**
 * The address this build answers on, and the words it answers with.
 *
 * This module is imported by `app/layout.tsx`, which runs for every route, so
 * it must stay free of the content loader. The page inventory — which imports
 * the spine and the reading corpus — lives next door in `indexable.ts`.
 *
 * Dao has one reason to be findable: everything in it is free, so a search for
 * "HSK 1 greetings lesson" or "easy Chinese reading with pinyin" should be able
 * to land on the lesson itself rather than on a marketing page. That means the
 * address the pages are written with has to be the deployed one, not
 * `localhost`.
 *
 * The base URL is resolved the way the host already tells us: an explicit
 * `NEXT_PUBLIC_SITE_URL` wins, then Vercel's own production domain, then the
 * dev server. There is no invented domain in the source.
 */

export const SITE_NAME = "Dao";

export const SITE_TITLE = "Dao — free Mandarin Chinese, from zero";

/**
 * The counts are content, not marketing: `lib/site/meta.test.ts` reads them
 * back from the spine and the reading library, so this sentence cannot outlive
 * the material it describes.
 */
export const SITE_DESCRIPTION =
  "Free HSK 1–9 Mandarin: 175 audio lessons, 525 graded readings, tone and dictation drills. No sign-up, no subscription — progress saves in your browser.";

const LOCAL = "http://localhost:3000";

export function siteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");

  // Set by Vercel on every build and deployment. The production domain is the
  // canonical one; a preview URL would index a copy that disappears.
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return `https://${vercel.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;

  return LOCAL;
}

/** `/path` -> a resolvable absolute URL on this build's address. */
export function absolute(path: string, base = siteUrl()): string {
  const root = base.replace(/\/+$/, "");
  return path === "/" ? `${root}/` : `${root}${path}`;
}
