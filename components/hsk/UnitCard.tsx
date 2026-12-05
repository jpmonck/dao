import Link from "next/link";

import type { UnitSummary } from "@/lib/content/load";
import { cn } from "@/lib/utils";

import { WordChip } from "./WordChip";

/**
 * Presentational unit card. The whole card is one link, so mouse and keyboard
 * users follow the same path to the lesson.
 */
export function UnitCard({
  unit,
  className,
}: {
  unit: UnitSummary;
  className?: string;
}) {
  const samples = unit.sampleWords.slice(0, 3);

  return (
    <li className={cn("h-full", className)}>
      <article className="h-full">
        <Link
          href={`/hsk/unit/${unit.id}`}
          className="group flex h-full flex-col gap-3 rounded-panel border border-border bg-card p-4 text-card-foreground transition-colors hover:bg-secondary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:p-5"
        >
          <div className="flex items-start justify-between gap-3">
            <span className="rounded-full border border-border bg-secondary px-2 py-0.5 text-xs font-medium tabular-nums text-seal">
              Unit {unit.index}
            </span>
            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
              {unit.measuredMinutes ?? unit.targetMinutes} min
            </span>
          </div>

          <div className="space-y-1">
            <h3 className="text-base font-semibold leading-snug group-hover:underline group-hover:underline-offset-2">
              {unit.title}
            </h3>
            <p className="text-sm leading-snug text-muted-foreground">
              <span lang="zh-CN">{unit.subtitle}</span>
            </p>
            <p className="text-sm leading-snug text-foreground/80">
              {unit.scenario}
            </p>
          </div>

          <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
            <div className="flex items-baseline gap-1">
              <dt className="text-muted-foreground">Words</dt>
              <dd className="font-medium tabular-nums">{unit.wordCount}</dd>
            </div>
            <div className="flex items-baseline gap-1">
              <dt className="text-muted-foreground">Grammar</dt>
              <dd className="font-medium tabular-nums">{unit.grammarCount}</dd>
            </div>
          </dl>

          {samples.length > 0 ? (
            <ul
              aria-label={`Sample words in ${unit.title}`}
              className="mt-auto grid grid-cols-1 gap-1.5"
            >
              {samples.map((word) => (
                <li key={`${word.hanzi}-${word.pinyin}`} className="min-w-0">
                  <WordChip
                    hanzi={word.hanzi}
                    pinyin={word.pinyin}
                    gloss={word.gloss}
                  />
                </li>
              ))}
            </ul>
          ) : null}

          <span className="text-xs font-medium text-primary">Open unit</span>
        </Link>
      </article>
    </li>
  );
}
