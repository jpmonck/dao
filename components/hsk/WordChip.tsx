import { cn } from "@/lib/utils";

export interface WordChipProps {
  hanzi: string;
  pinyin: string;
  gloss: string;
  /** One entry per character, 0 meaning the neutral tone. */
  tones?: number[];
  className?: string;
}

function formatTone(tone: number): string {
  return tone === 0 ? "neutral tone" : `tone ${tone}`;
}

/**
 * Compact, non-interactive word summary: hanzi, pinyin, gloss and the tones
 * spelled out in words so the information is never carried by colour alone.
 */
export function WordChip({
  hanzi,
  pinyin,
  gloss,
  tones,
  className,
}: WordChipProps) {
  const toneText =
    tones && tones.length > 0 ? tones.map(formatTone).join(", ") : null;

  return (
    <span
      className={cn(
        "flex h-full flex-col gap-0.5 rounded-chip border border-border bg-secondary/60 px-2.5 py-2",
        className,
      )}
    >
      <span lang="zh-CN" className="text-base font-medium leading-tight">
        {hanzi}
      </span>
      <span className="text-xs leading-tight text-foreground/80">{pinyin}</span>
      <span className="text-xs leading-snug text-muted-foreground">
        {gloss || "No gloss available"}
      </span>
      {toneText ? (
        <span className="mt-auto pt-0.5 text-[11px] leading-tight text-muted-foreground">
          {toneText}
        </span>
      ) : null}
    </span>
  );
}
