import Link from "next/link";

import { cn } from "@/lib/utils";

export interface BandRailItem {
  band: number;
  label: string;
  href: string;
  words: number;
  units: number;
}

/**
 * Horizontal band switcher. Every item is a real link, so arrow keys, Tab,
 * Enter and browser shortcuts all work without extra JavaScript.
 */
export function BandRail({
  bands,
  activeBand,
  className,
}: {
  bands: BandRailItem[];
  activeBand?: number;
  className?: string;
}) {
  const counts = new Intl.NumberFormat("en-US");

  return (
    <nav aria-label="HSK bands" className={cn("w-full", className)}>
      <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
        {bands.map((band) => {
          const isActive = band.band === activeBand;
          return (
            <li key={band.band} className="shrink-0">
              <Link
                href={band.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex min-w-32 flex-col gap-0.5 rounded-chip border px-3 py-2 transition-colors",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                  isActive
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-foreground hover:bg-secondary",
                )}
              >
                <span
                  className={cn(
                    "text-sm font-semibold",
                    isActive && "underline decoration-2 underline-offset-2",
                  )}
                >
                  {band.label}
                </span>
                <span
                  className={cn(
                    "text-xs tabular-nums",
                    isActive
                      ? "text-primary-foreground/90"
                      : "text-muted-foreground",
                  )}
                >
                  {counts.format(band.units)} units / {counts.format(band.words)}{" "}
                  words
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
