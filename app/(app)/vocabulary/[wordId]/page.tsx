import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { SpeakButton } from "@/components/vocabulary/SpeakButton";
import { audioUrlForKey } from "@/lib/audio/manifest";
import { BAND_LABELS, type HskBand } from "@/content/schema";
import {
  getCharacter,
  getGrammarForUnit,
  getGrammarForWord,
  getUnit,
  getWord,
} from "@/lib/content/load";
import { grammarTitle } from "@/lib/grammar/display";
import { displaySerif } from "@/lib/fonts/display";

const TONE_LABEL: Record<number, string> = {
  0: "neutral",
  1: "first",
  2: "second",
  3: "third",
  4: "fourth",
};

interface PageProps {
  params: Promise<{ wordId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { wordId } = await params;
  const word = getWord(wordId);
  if (!word) return { title: "Word not found" };
  const gloss = word.meanings[0] ?? "";
  return {
    title: `${word.hanzi} ${word.pinyin} — ${gloss}`,
    description: `HSK ${word.band} word ${word.hanzi} (${word.pinyin}): ${word.meanings.join("; ")}.`,
  };
}

export default async function WordPage({ params }: PageProps) {
  const { wordId } = await params;
  const word = getWord(wordId);
  if (!word) notFound();

  const unit = getUnit(word.unitId);
  const bandLabel = BAND_LABELS[word.band as HskBand];
  const grammar = getGrammarForUnit(word.unitId);
  const example = grammar
    .flatMap((point) => point.examples)
    .find((candidate) => candidate.zh.includes(word.hanzi));
  const relatedGrammar = getGrammarForWord(word.hanzi, word.band as HskBand, 4);
  const toneFocus = Array.from(new Set(word.tones.filter((tone) => tone >= 1 && tone <= 4)));
  const focus = toneFocus.length > 0 ? toneFocus.join(",") : "1,2,3,4";

  return (
    <div className={`min-h-surface bg-background text-foreground ${displaySerif.variable}`}>
      <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            <li>
              <Link href="/vocabulary" className="rounded-chip underline-offset-4 hover:text-foreground hover:underline">
                Vocabulary
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li>
              <Link
                href={`/vocabulary?band=${word.band}`}
                className="rounded-chip underline-offset-4 hover:text-foreground hover:underline"
              >
                {bandLabel}
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="font-medium text-foreground">
              {word.hanzi}
            </li>
          </ol>
        </nav>

        <header className="mt-6">
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
            <h1 lang="zh-CN" className="font-display text-display">
              {word.hanzi}
            </h1>
            <p className="text-xl text-muted-foreground">{word.pinyin}</p>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <SpeakButton
              text={word.hanzi}
              src={audioUrlForKey(word.audioKey)}
              label={`Hear ${word.hanzi}`}
            />
            <span className="text-xs text-muted-foreground">
              {word.tones.map((tone) => TONE_LABEL[tone] ?? `tone ${tone}`).join(" · ")}
            </span>
          </div>

          <ul className="mt-4 space-y-1">
            {word.meanings.map((meaning) => (
              <li key={meaning} className="text-base leading-relaxed">
                {meaning}
              </li>
            ))}
            {word.meanings.length === 0 ? (
              <li className="text-sm text-muted-foreground">No English gloss recorded.</li>
            ) : null}
          </ul>

          <dl className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { label: "Band", value: bandLabel },
              { label: "Radical", value: word.radical ?? "—" },
              { label: "Frequency rank", value: word.frequency ? `#${word.frequency.toLocaleString("en-US")}` : "—" },
              { label: "Part of speech", value: word.pos.length > 0 ? word.pos.join(", ") : "—" },
            ].map((row) => (
              <div key={row.label} className="rounded-chip border border-border bg-card p-3">
                <dt className="text-xs text-muted-foreground">{row.label}</dt>
                <dd className="mt-1 text-sm font-medium">{row.value}</dd>
              </div>
            ))}
          </dl>
        </header>

        <section aria-labelledby="characters-heading" className="mt-10 border-t border-border pt-8">
          <h2 id="characters-heading" className="text-h2 font-semibold">
            Characters
          </h2>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            {word.chars.map((char) => {
              const entry = getCharacter(char);
              return (
                <li key={char} className="rounded-chip border border-border bg-card p-4">
                  <div className="flex items-baseline gap-3">
                    <span lang="zh-CN" className="text-3xl font-semibold">
                      {char}
                    </span>
                    <span className="text-sm text-muted-foreground">{entry?.pinyin ?? "—"}</span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                    {entry
                      ? [
                          entry.radical ? `radical ${entry.radical}` : null,
                          entry.strokes ? `${entry.strokes} strokes` : null,
                          `introduced in ${BAND_LABELS[entry.band as HskBand]}`,
                          entry.writing ? "required for handwriting" : "recognition only",
                        ]
                          .filter(Boolean)
                          .join(" · ")
                      : "No character record."}
                  </p>
                </li>
              );
            })}
          </ul>
        </section>

        {example ? (
          <section aria-labelledby="example-heading" className="mt-10 border-t border-border pt-8">
            <h2 id="example-heading" className="text-h2 font-semibold">
              In a sentence
            </h2>
            <blockquote className="mt-3 rounded-chip border border-border bg-card p-4">
              <p lang="zh-CN" className="text-lg leading-relaxed">
                {example.zh}
              </p>
              {example.en ? (
                <p className="mt-1 text-sm text-muted-foreground">{example.en}</p>
              ) : null}
            </blockquote>
            <SpeakButton
              text={example.zh}
              src={audioUrlForKey(`s:${example.zh}`)}
              label="Hear the example sentence"
            />
          </section>
        ) : null}

        {relatedGrammar.length > 0 ? (
          <section aria-labelledby="grammar-heading" className="mt-10 border-t border-border pt-8">
            <h2 id="grammar-heading" className="text-h2 font-semibold">
              Grammar points using this word
            </h2>
            <ul className="mt-3 space-y-2">
              {relatedGrammar.map((point) => (
                <li key={point.id}>
                  <Link
                    href={`/grammar/${point.id}`}
                    className="block rounded-chip border border-border bg-card p-4 transition-colors hover:border-primary"
                  >
                    <span className="flex flex-wrap items-baseline justify-between gap-2">
                      <span lang="zh-CN" className="text-base font-medium">
                        {grammarTitle(point.title)}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {point.categoryEnglish}
                      </span>
                    </span>
                    {point.pattern ? (
                      <span className="mt-1 block text-sm text-muted-foreground">
                        {point.pattern}
                      </span>
                    ) : null}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section aria-labelledby="practice-heading" className="mt-10 border-t border-border pt-8">
          <h2 id="practice-heading" className="text-h2 font-semibold">
            Practice this word
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {unit ? (
              <>
                It is taught in{" "}
                <Link href={`/hsk/unit/${unit.id}`} className="font-medium text-primary underline underline-offset-4">
                  {unit.title}
                </Link>
                . The drills stay inside {bandLabel} vocabulary.
              </>
            ) : (
              `The drills stay inside ${bandLabel} vocabulary.`
            )}
          </p>
          <div className="mt-4 grid gap-2 sm:grid-cols-3">
            <Link
              href={`/drills/tone?focus=${focus}`}
              className="rounded-chip border border-border bg-card p-4 transition-colors hover:border-primary"
            >
              <span className="block text-sm font-medium">Tone drill</span>
              <span className="mt-1 block text-xs text-muted-foreground">
                {toneFocus.length > 0
                  ? `${toneFocus.map((tone) => TONE_LABEL[tone]).join(" + ")} tone contrasts`
                  : "Neutral tone — try the listening drill"}
              </span>
            </Link>
            <Link
              href={`/drills/grammar?band=${word.band}`}
              className="rounded-chip border border-border bg-card p-4 transition-colors hover:border-primary"
            >
              <span className="block text-sm font-medium">Sentence building</span>
              <span className="mt-1 block text-xs text-muted-foreground">{bandLabel} word order</span>
            </Link>
            <Link
              href={`/drills/listening?band=${word.band}`}
              className="rounded-chip border border-border bg-card p-4 transition-colors hover:border-primary"
            >
              <span className="block text-sm font-medium">Listening</span>
              <span className="mt-1 block text-xs text-muted-foreground">{bandLabel} dialogue lines</span>
            </Link>
          </div>
        </section>

        <nav aria-label="Word links" className="mt-10 border-t border-border pt-6">
          <Link href={`/vocabulary?band=${word.band}`} className="text-sm font-medium text-primary underline-offset-4 hover:underline">
            All {bandLabel} words
          </Link>
        </nav>
      </div>
    </div>
  );
}
