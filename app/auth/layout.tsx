import type { Metadata } from "next";

/**
 * The three auth screens are a form, not a destination.
 *
 * They inherit the root title and would otherwise be submitted in the sitemap's
 * shadow — `robots.ts` disallows `/auth/`, but a crawler that arrives from a
 * link still reads the page, and a sign-in form has nothing to rank for. The
 * canonical curriculum pages are where a search should land.
 */
export const metadata: Metadata = {
  robots: { index: false, follow: true },
};

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return children;
}
