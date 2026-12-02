import type { Metadata } from "next";

/**
 * A client page cannot export metadata, so the document title for the feature
 * index lives in a pass-through layout.
 */
export const metadata: Metadata = {
  title: "Features",
};

export default function FeaturesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
