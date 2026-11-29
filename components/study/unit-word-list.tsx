import Link from "next/link";

export interface UnitWord {
  id: string;
  hanzi: string;
  pinyin: string;
  gloss: string;
}

/**
 * The unit's vocabulary, as hairlines instead of cards.
 *
 * `WordChip` lives under components/hsk and is shared with other routes, so
 * this page gets a local variant: same information (hanzi, pinyin, gloss), no
 * rounded box, and one uninterrupted column of text on narrow screens.
 */
export function UnitWordList({
  words,
  label,
}: {
  words: UnitWord[];
  label: string;
}) {
  return (
    <ul
      aria-label={label}
      className="mt-2 grid grid-cols-1 border-t border-border sm:grid-cols-2 sm:gap-x-10"
    >
      {words.map((word) => (
        <li key={word.id} className="min-w-0 border-b border-border">
          <Link
            href={`/vocabulary/${word.id}`}
            className="group flex min-h-11 items-baseline gap-3 py-3 transition-colors duration-[160ms] hover:text-brand"
          >
            <span
              lang="zh-CN"
              className="w-[3.5em] shrink-0 text-xl leading-tight text-text transition-colors duration-[160ms] group-hover:text-brand"
            >
              {word.hanzi}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-small leading-snug text-text-muted">
                {word.pinyin}
              </span>
              <span className="mt-0.5 block text-small leading-snug text-text">
                {word.gloss || "No gloss available"}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
