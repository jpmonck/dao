import type { MetadataRoute } from "next";

import { siteUrl } from "@/lib/site/meta";

/**
 * What a crawler may read, and what is one person's business.
 *
 * The public curriculum is open: every lesson, reading and drill is free, so
 * there is no reason to hide any of it from an index. Four routes are the
 * exception, and all four have the same reason — they render *your* state, and
 * for an anonymous visitor that state is empty:
 *
 * - `/dashboard`, `/profile` and `/conversation/history` redirect to sign-in,
 *   because their whole subject is one person's account.
 * - `/api/` is not a page.
 * - `/auth/` is a form, not a destination; the callback carries a one-time code.
 *
 * `googleBot` repeats the rules rather than inheriting them: a crawler that
 * reads only its own stanza (some do) would otherwise be allowed everywhere.
 */
export const dynamic = "force-static";

const PRIVATE = ["/dashboard", "/profile", "/conversation/history", "/api/", "/auth/"];

export default function robots(): MetadataRoute.Robots {
  const rules = {
    allow: "/",
    disallow: PRIVATE,
  };

  return {
    rules: [{ userAgent: "*", ...rules }, { userAgent: "googleBot", ...rules }],
    sitemap: `${siteUrl()}/sitemap.xml`,
    host: siteUrl(),
  };
}
