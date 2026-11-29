import Link from "next/link";
import { notFound } from "next/navigation";

import { LessonSessionPlayer } from "@/components/audio/LessonSessionPlayer";
import { DialogueReader } from "@/components/hsk/DialogueReader";
import { UnitCompleteButton } from "@/components/hsk/UnitCompleteButton";
import { WordChip } from "@/components/hsk/WordChip";
import { BAND_LABELS, type HskBand } from "@/content/schema";
import { usesOnlyMetVocabulary } from "@/lib/audio/build-lesson";
import { grammarTitle } from "@/lib/grammar/display";
import {
  getDialogue,
  getGrammarForUnit,
  getLessonScript,
  getUnit,
  getWordsForUnit,
  getWordsTaughtBefore,
} from "@/lib/content/load";

export const dynamic = "force-static";

const numberFormat = new Intl.NumberFormat("en-US");

function bandSlug(band: number): string {
  return band === 7 ? "7-9" : String(band);
}

export default async function HskUnitPage({
  params,
}: {
  params: Promise<{ unitId: string }>;
}) {
  const { unitId } = await params;

  const unit = getUnit(unitId);
  if (!unit) notFound();

  const lesson = getLessonScript(unitId);
  if (!lesson) notFound();

  const { script } = lesson;
  const dialogue = getDialogue(unitId);
  const words = getWordsForUnit(unitId);
  const grammar = getGrammarForUnit(unitId);
  /**
   * Everything the learner can read by now. Grammar examples are filed under
   * the point, not the unit, so the official example for a unit-1 point can be
   * 我哥哥是大学生。 — words from units 5 and 18. Prefer an example this learner
   * can actually read, and say so when none exists.
   */
  const metWords = [...getWordsTaughtBefore(unit), ...words];
  const bandLabel = BAND_LABELS[unit.band as HskBand];
  const unitTones = Array.from(
    new Set(
      words
        .flatMap((word) => word.tones)
        .filter((tone): tone is 1 | 2 | 3 | 4 => tone >= 1 && tone <= 4),
    ),
  ).sort();
  const toneFocus = unitTones.length > 0 ? unitTones.join(",") : "1,2,3,4";

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            <li>
              <Link
                href="/hsk"
                className="rounded-sm underline-offset-4 hover:underline hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                HSK spine
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li>
              <Link
                href={`/hsk/${bandSlug(unit.band)}`}
                className="rounded-sm underline-offset-4 hover:underline hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                {bandLabel}
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="font-medium text-foreground">
              Unit {unit.index}
            </li>
          </ol>
        </nav>

        <header className="mt-6 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            {bandLabel} / Unit {unit.index}
          </p>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            {script.title}
          </h1>
          <p className="text-sm text-muted-foreground">
            <span lang="zh-CN">{unit.subtitle}</span>
          </p>
          <p className="text-base leading-relaxed text-foreground/80">
            {script.scenario}
          </p>
          <div className="pt-1">
            <UnitCompleteButton unitId={unit.id} />
          </div>

          <dl className="grid grid-cols-2 gap-2 pt-2 sm:grid-cols-3">
            <div className="rounded-lg border border-border bg-card p-3">
              <dt className="text-xs text-muted-foreground">Minutes</dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums">
                {unit.targetMinutes}
              </dd>
            </div>
            <div className="rounded-lg border border-border bg-card p-3">
              <dt className="text-xs text-muted-foreground">Words</dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums">
                {numberFormat.format(words.length)}
              </dd>
            </div>
            <div className="rounded-lg border border-border bg-card p-3">
              <dt className="text-xs text-muted-foreground">Grammar points</dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums">
                {numberFormat.format(grammar.length)}
              </dd>
            </div>
          </dl>
        </header>

        <section
          aria-labelledby="audio-lesson-heading"
          className="mt-8 border-t border-border pt-8"
        >
          <h2 id="audio-lesson-heading" className="sr-only">
            Audio lesson
          </h2>
          <LessonSessionPlayer script={script} />
        </section>

        {dialogue ? (
          <div className="mt-10 border-t border-border pt-8">
            <DialogueReader dialogue={dialogue} />
          </div>
        ) : null}

        <section
          aria-labelledby="words-heading"
          className="mt-10 border-t border-border pt-8"
        >
          <h2 id="words-heading" className="text-xl font-semibold">
            Words
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {numberFormat.format(words.length)} words in {bandLabel} unit{" "}
            {unit.index}.
          </p>

          {words.length > 0 ? (
            <ul
              aria-label={`Words in ${unit.title}`}
              className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2"
            >
              {words.map((word) => (
                <li key={word.id} className="min-w-0">
                  <Link
                    href={`/vocabulary/${word.id}`}
                    className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <WordChip
                      hanzi={word.hanzi}
                      pinyin={word.pinyin}
                      gloss={word.meanings[0] ?? ""}
                      tones={word.tones}
                    />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-muted-foreground">
              No words have been recorded for this unit yet.
            </p>
          )}
        </section>

        <section
          aria-labelledby="grammar-heading"
          className="mt-10 border-t border-border pt-8"
        >
          <h2 id="grammar-heading" className="text-xl font-semibold">
            Grammar
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {numberFormat.format(grammar.length)} grammar points for this unit.
          </p>

          {grammar.length > 0 ? (
            <ul className="mt-4 space-y-3">
              {grammar.map((point) => {
                const readable = point.examples.find(
                  (candidate) => candidate.zh && usesOnlyMetVocabulary(candidate.zh, metWords),
                );
                const example = readable ?? point.examples[0] ?? null;
                const exampleAhead = Boolean(example && !readable);
                const name = grammarTitle(point.title);
                const english = point.titleEnglish ?? null;
                return (
                  <li
                    key={point.id}
                    className="rounded-lg border border-border bg-card p-4"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="text-base font-semibold">
                        <Link
                          href={`/grammar/${point.id}`}
                          className="underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {english ?? name}
                        </Link>
                        {english ? (
                          <span
                            lang="zh-CN"
                            className="ml-2 text-sm font-normal text-muted-foreground"
                          >
                            {name}
                          </span>
                        ) : null}
                      </h3>
                      <span className="text-xs text-muted-foreground">
                        {point.categoryEnglish}
                      </span>
                    </div>

                    {point.explanation ? (
                      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                        {point.explanation}
                      </p>
                    ) : null}

                    <p className="mt-2 text-sm leading-relaxed">
                      <span className="font-medium text-muted-foreground">
                        Pattern:{" "}
                      </span>
                      <span lang="zh-CN">{point.pattern ?? "Not listed"}</span>
                    </p>

                    {example ? (
                      <>
                        <p className="mt-1.5 text-sm leading-relaxed">
                          <span className="font-medium text-muted-foreground">
                            Example:{" "}
                          </span>
                          <span lang="zh-CN">{example.zh}</span>
                          {example.en ? (
                            <span className="text-muted-foreground">
                              {" "}
                              ({example.en})
                            </span>
                          ) : null}
                        </p>
                        {exampleAhead ? (
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            This example uses words from later units.
                          </p>
                        ) : null}
                      </>
                    ) : null}

                    <Link
                      href={`/grammar/${point.id}`}
                      className="mt-2 inline-block text-sm font-medium text-primary underline underline-offset-4"
                    >
                      Read this point →
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-muted-foreground">
              No grammar points have been recorded for this unit yet.
            </p>
          )}
        </section>

        <section
          aria-labelledby="practice-heading"
          className="mt-10 border-t border-border pt-8"
        >
          <h2 id="practice-heading" className="text-xl font-semibold">
            Practice this unit
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Drills stay inside {bandLabel} vocabulary. The tone drill is aimed at
            the tones that actually appear in these words; sentence building and
            listening draw on the whole band, so they can include words from
            units you have not reached yet — every prompt carries its English.
          </p>
          {unit.band === 1 && unit.index === 1 ? (
            <p className="mt-3 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 text-sm leading-relaxed">
              Never heard the tones?{" "}
              <Link
                href="/drills/tone/first"
                className="font-medium text-primary underline underline-offset-4"
              >
                The six-minute first-tones lesson
              </Link>{" "}
              comes before this unit, not after it. Every word below depends on it.
            </p>
          ) : null}
          <div className="mt-4 grid gap-2 sm:grid-cols-3">
            <Link
              href={`/drills/tone?focus=${toneFocus}`}
              className="rounded-lg border border-border bg-card p-4 transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <span className="block text-sm font-medium">Tone drill</span>
              <span className="mt-1 block text-xs text-muted-foreground">
                Tones {unitTones.join(", ")} — hear the difference and label it.
              </span>
            </Link>
            <Link
              href={`/drills/grammar?band=${unit.band}`}
              className="rounded-lg border border-border bg-card p-4 transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <span className="block text-sm font-medium">Sentence building</span>
              <span className="mt-1 block text-xs text-muted-foreground">
                Put {bandLabel} sentences back in order.
              </span>
            </Link>
            <Link
              href={`/drills/listening?band=${unit.band}`}
              className="rounded-lg border border-border bg-card p-4 transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <span className="block text-sm font-medium">Listening</span>
              <span className="mt-1 block text-xs text-muted-foreground">
                Understand lines from {bandLabel} dialogues.
              </span>
            </Link>
          </div>
        </section>

        <nav
          aria-label="Unit links"
          className="mt-10 border-t border-border pt-6"
        >
          <Link
            href={`/hsk/${bandSlug(unit.band)}`}
            className="text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            Back to {bandLabel} units
          </Link>
        </nav>
      </div>
    </main>
  );
}
