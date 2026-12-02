import type { Metadata } from "next";

/**
 * The settings page is a client component — it reads theme, language and this
 * device's storage, so it cannot export metadata itself. The title lives here,
 * which is the supported way to give a client page a document title.
 */
export const metadata: Metadata = {
  title: "Settings",
  // Nothing on this page is per-learner content worth indexing, and it renders
  // a client-side "checking" state that a crawler would cache.
  robots: { index: false },
};

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
