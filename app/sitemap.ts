import type { MetadataRoute } from "next";

import { indexablePages } from "@/lib/site/indexable";
import { absolute } from "@/lib/site/meta";

/**
 * The sitemap is the curriculum.
 *
 * Dao's promise is that nobody has to buy anything to learn, but a free lesson
 * that no search can find is only free in principle. Every unit, every graded
 * reading and every grammar point has a stable public address, and this file
 * lists all of them; `lib/site.ts` decides which ones and `lib/site.test.ts`
 * holds the count against the content on disk, so the map cannot quietly go
 * stale as the spine grows.
 *
 * `lastModified` is deliberately absent: content is committed and built, so the
 * only date available here is the build's, and a page is not modified merely
 * because it was redeployed.
 */
export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  return indexablePages().map((page) => ({
    url: absolute(page.path),
    changeFrequency: page.changeFrequency,
    priority: page.priority,
  }));
}
