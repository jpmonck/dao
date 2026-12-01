import { getGrammarPoints, getUnits } from "@/lib/content/load";
import { readingTable } from "@/lib/reading/corpus";

/**
 * Every free page that has a durable address.
 *
 * The sitemap is the curriculum: a free lesson that no search can find is only
 * free in principle. So the list is derived from the content on disk rather
 * than hand-maintained — a unit added to the spine appears in the sitemap the
 * next time the app is built, and `lib/site/indexable.test.ts` holds the total
 * against the material.
 *
 * What is *not* here, and why:
 *
 * - Pages whose whole subject is one person's private state (`/dashboard`,
 *   `/profile`, `/conversation/history`) redirect an anonymous reader, so
 *   there is nothing to index.
 * - Per-character (`/characters/[char]`) and per-word
 *   (`/vocabulary/[wordId]`) routes: 5,000 and 20,000 one-glyph pages would
 *   bury the 1,400 pages that teach something. They stay reachable by the app's
 *   own search, which is what they are for.
 */

export interface IndexablePage {
  path: string;
  /** 0–1. Hubs outrank the pages they lead to. */
  priority: number;
  changeFrequency: "weekly" | "monthly";
}

/**
 * The hubs a stranger can use cold: no account, no setup, no purchase.
 * `/settings` is absent: it edits this device's preferences and reads as empty
 * to anyone else.
 */
const HUBS: IndexablePage[] = [
  { path: "/", priority: 1, changeFrequency: "weekly" },
  { path: "/today", priority: 0.9, changeFrequency: "weekly" },
  { path: "/hsk", priority: 0.9, changeFrequency: "weekly" },
  { path: "/read", priority: 0.9, changeFrequency: "weekly" },
  { path: "/drills", priority: 0.8, changeFrequency: "weekly" },
  { path: "/roadmap", priority: 0.8, changeFrequency: "monthly" },
  { path: "/grammar", priority: 0.8, changeFrequency: "monthly" },
  { path: "/atlas", priority: 0.7, changeFrequency: "monthly" },
  { path: "/characters", priority: 0.7, changeFrequency: "monthly" },
  { path: "/vocabulary", priority: 0.7, changeFrequency: "monthly" },
  { path: "/review", priority: 0.7, changeFrequency: "weekly" },
  { path: "/plan", priority: 0.7, changeFrequency: "monthly" },
  { path: "/progress", priority: 0.6, changeFrequency: "weekly" },
  { path: "/immerse", priority: 0.6, changeFrequency: "monthly" },
  { path: "/exam", priority: 0.6, changeFrequency: "monthly" },
  { path: "/tutors", priority: 0.6, changeFrequency: "monthly" },
  { path: "/pronounce", priority: 0.6, changeFrequency: "monthly" },
  { path: "/write", priority: 0.6, changeFrequency: "monthly" },
  { path: "/speaking", priority: 0.6, changeFrequency: "monthly" },
  { path: "/features", priority: 0.5, changeFrequency: "monthly" },
  { path: "/placement", priority: 0.5, changeFrequency: "monthly" },
  { path: "/shapes", priority: 0.4, changeFrequency: "monthly" },
];

const BAND_SLUGS = ["1", "2", "3", "4", "5", "6", "7-9"] as const;

/**
 * The drills are separate pages with separate material — a tone-pair trainer
 * and a news-listening shelf share nothing but the word "drill". They are
 * reachable from `/drills`, but a page that only a second click reveals is
 * ranked like one, so each gets its own line.
 */
const DRILL_HUBS = [
  "bei",
  "characters",
  "complements",
  "dictation",
  "essay",
  "fast-speech",
  "grammar",
  "idioms",
  "listening",
  "news",
  "news-listening",
  "podcast",
  "prose",
  "reading",
  "report",
  "speaking",
  "tone",
  "tones",
  "tones-connected",
  "vocabulary",
] as const;

/** The unit page asks for a band slug; band 7 is filed as 7-9. */
export function bandSlug(band: number): string {
  return band === 7 ? "7-9" : String(band);
}

export function indexablePages(): IndexablePage[] {
  const pages: IndexablePage[] = [...HUBS];

  for (const slug of BAND_SLUGS) {
    pages.push({ path: `/hsk/${slug}`, priority: 0.8, changeFrequency: "monthly" });
  }

  for (const slug of DRILL_HUBS) {
    pages.push({ path: `/drills/${slug}`, priority: 0.6, changeFrequency: "monthly" });
  }

  for (const unit of getUnits()) {
    pages.push({
      path: `/hsk/unit/${unit.id}`,
      priority: 0.7,
      changeFrequency: "monthly",
    });
  }

  for (const reading of readingTable()) {
    pages.push({
      path: `/read/${reading.id}`,
      priority: 0.6,
      changeFrequency: "monthly",
    });
  }

  for (const point of getGrammarPoints()) {
    pages.push({
      path: `/grammar/${point.id}`,
      priority: 0.5,
      changeFrequency: "monthly",
    });
  }

  return pages;
}
