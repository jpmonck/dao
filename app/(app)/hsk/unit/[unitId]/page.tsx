import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { LessonSessionPlayer } from "@/components/audio/LessonSessionPlayer";
import { FeedbackFlag } from "@/components/feedback/FeedbackFlag";
import { DialogueReader } from "@/components/hsk/DialogueReader";
import { UnitCompleteButton } from "@/components/hsk/UnitCompleteButton";
import { UnitReviewSeed } from "@/components/study/unit-review-seed";
import { UnitWordList } from "@/components/study/unit-word-list";
import {
  BAND_LABELS,
  HSK_BANDS,
  type HskBand,
} from "@/content/schema";
import { readableExample } from "@/lib/content/grammar-readiness";
import { dialogueAudioForText } from "@/lib/audio/dialogue-audio";
import { audioUrlForKey } from "@/lib/audio/manifest";
import { lessonClock, lessonMinutes, measurableLesson } from "@/lib/audio/length";
import { grammarTitle } from "@/lib/grammar/display";
import {
  getDialogue,
  getGrammarForUnit,
  getLessonScript,
  getManifest,
  getUnit,
  getUnits,
  getWordsForUnit,
  getWordsTaughtBefore,
} from "@/lib/content/load";
import { displaySerif } from "@/lib/fonts/display";
import { MotionProvider } from "@/components/motion/motion-provider";

export const dynamic = "force-static";

/**
 * The 175 units are the product and each has a fixed address, so they are
 * prerendered rather than generated on first request: a learner following a
 * search result should never wait for a cold function to read the spine.
 */
export function generateStaticParams() {
  return getUnits().map((unit) => ({ unitId: unit.id }));
}

/**
 * Each unit carries its own title and description.
 *
 * Without this every one of the 175 units rendered the root document title, so
 * a search for "HSK 1 greetings" had 175 identical answers to choose from and
 * no reason to pick any of them. The Chinese title leads because that is what
 * the page is called in the curriculum; the English gloss follows because that
 * is what a beginner searches with.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ unitId: string }>;
}): Promise<Metadata> {
  const { unitId } = await params;
  const unit = getUnit(unitId);
  if (!unit) return { title: "Unit not found" };

  const bandLabel = BAND_LABELS[unit.band as HskBand];
  const chinese = isChinese(unit.title) ? unit.title : unit.subtitle;
  const gloss = isChinese(unit.title) ? unit.subtitle : unit.title;
  const words = getWordsForUnit(unitId);
  const title = `${chinese} (${gloss}) — ${bandLabel} unit ${unit.index}`;
  const description = `${unit.scenario}. ${bandLabel} lesson ${unit.index} of ${getUnits(unit.band as HskBand).length}: ${words
    .slice(0, 5)
    .map((word) => `${word.hanzi} ${word.pinyin}`)
    .join(", ")} and ${Math.max(0, words.length - 5)} more, with recorded dialogue, grammar and review.`;

  return {
    title,
    description,
    alternates: { canonical: `/hsk/unit/${unit.id}` },
    openGraph: { type: "article", title, description, url: `/hsk/unit/${unit.id}` },
  };
}

const numberFormat = new Intl.NumberFormat("en-US");

function bandSlug(band: number): string {
  return band === 7 ? "7-9" : String(band);
}

function isChinese(value: string): boolean {
  return /[\u3400-\u9fff]/.test(value);
}

/** The one character the hero is built around: the unit's first hanzi. */
function heroCharacter(...candidates: string[]): string {
  for (const candidate of candidates) {
    const found = Array.from(candidate).find((char) => isChinese(char));
    if (found) return found;
  }
  return "道";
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
  /**
   * The length of this lesson, not the band's average.
   *
   * `unit.targetMinutes` is the band mean the planner budgets with; individual
   * lessons run from 8 to 13 minutes inside HSK 1 alone. Printing the average
   * next to a player whose clock reads 10:36 is a number the learner can see is
   * wrong, so the interface uses the measurement when there is one.
   */
  const minutes = measurableLesson(script.totalMs)
    ? lessonMinutes(script.totalMs)
    : unit.targetMinutes;
  const clock = measurableLesson(script.totalMs) ? lessonClock(script.totalMs) : null;
  const dialogue = getDialogue(unitId);
  /**
   * Resolve each turn's recorded clip here, on the server.
   *
   * `dialogueAudioForText` is the same resolver the dictation drills and mock
   * papers already use, so there is one mapping from a line to its file and no
   * second naming scheme. A `null` is a line the corpus has no recording for:
   * the reader labels it and stays silent rather than voicing it.
   */
  const dialogueWithAudio = dialogue
    ? {
        ...dialogue,
        turns: dialogue.turns.map((turn) => ({
          ...turn,
          audio: dialogueAudioForText(dialogue.unitId, turn.hanzi),
        })),
      }
    : null;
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

  // Position in the mountain, not just in the band: the learner has to be able
  // to tell 20 units from 175.
  const bandUnits = getUnits(unit.band as HskBand);
  const bandPosition = Math.max(
    1,
    bandUnits.findIndex((entry) => entry.id === unit.id) + 1,
  );
  const unitsBefore = HSK_BANDS.filter((band) => band < unit.band).reduce(
    (sum, band) => sum + getUnits(band).length,
    0,
  );
  const curriculumPosition = unitsBefore + bandPosition;
  const curriculumTotal = getManifest().counts.units;
  const progressPercent = Math.min(
    100,
    Math.round((curriculumPosition / curriculumTotal) * 1000) / 10,
  );

  const previousUnit = bandUnits[bandPosition - 2] ?? null;
  const nextUnit = bandUnits[bandPosition] ?? null;

  const chineseTitle = isChinese(unit.title) ? unit.title : unit.subtitle;
  const englishTitle = chineseTitle === unit.title ? null : unit.title;
  const hero = heroCharacter(unit.title, unit.subtitle, ...words.map((word) => word.hanzi));

  return (
    <MotionProvider>
      <div className={`min-h-surface bg-background text-text ${displaySerif.variable}`}>
        {/*
          Completion turns these words into review cards in this browser. The
          component renders nothing; it is here because this page is where both
          completion paths live, so the handoff needs no extra call in the UI.
        */}
        <UnitReviewSeed
          unitId={unit.id}
          words={words.map((word) => ({
            id: word.id,
            hanzi: word.hanzi,
            pinyin: word.pinyin,
            gloss: word.meanings[0] ?? "",
            band: word.band,
            unitId: word.unitId,
            audioUrl: audioUrlForKey(word.audioKey) ?? undefined,
          }))}
        />
        {/* ---------------------------------------------------------- place */}
        {/*
          Not sticky: the global nav above it already is, and the bar carries no
          scroll-tracking state (the progress strip is curriculum position, not
          reading progress). Two stacked sticky bars would need the lower one
          offset by the nav's exact height plus border, which is the kind of
          hardcoded number that desyncs the moment the nav changes.
        */}
        <header className="border-b border-border bg-background">
          <div className="flex h-10 items-center gap-3 px-4 sm:px-6">
            <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
              <ol className="flex items-center gap-1.5 overflow-hidden text-micro uppercase text-text-muted">
                <li className="shrink-0">
                  <Link
                    href="/hsk"
                    className="transition-colors duration-[160ms] hover:text-text"
                  >
                    Lessons
                  </Link>
                </li>
                <li aria-hidden="true" className="shrink-0 opacity-60">
                  /
                </li>
                <li className="shrink-0">
                  <Link
                    href={`/hsk/${bandSlug(unit.band)}`}
                    className="transition-colors duration-[160ms] hover:text-text"
                  >
                    {bandLabel}
                  </Link>
                </li>
                <li aria-hidden="true" className="shrink-0 opacity-60">
                  /
                </li>
                <li aria-current="page" className="truncate text-text">
                  Unit {unit.index}
                </li>
              </ol>
            </nav>
            <p className="hidden shrink-0 text-micro uppercase text-text-muted tabular-nums md:block">
              Unit {unit.index} of {bandUnits.length}
              <span aria-hidden="true" className="px-1.5 opacity-60">
                ·
              </span>
              {curriculumPosition} of {curriculumTotal}
            </p>
          </div>
          {/* How far into the whole curriculum this unit sits. */}
          <div aria-hidden="true" className="h-[3px] w-full bg-surface">
            <div
              className="h-full bg-brand"
              style={{ width: `${progressPercent}%`, minWidth: "6px" }}
            />
          </div>
          <p className="sr-only">
            Unit {curriculumPosition} of {curriculumTotal} in the curriculum.
          </p>
        </header>

        {/* --------------------------------------------------------- hero */}
        <section className="relative overflow-hidden border-b border-border bg-surface">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-4 -top-4 select-none font-display text-[10rem] leading-none text-text opacity-[0.06] sm:-right-8 sm:-top-6 sm:text-[13.75rem]"
          >
            {hero}
          </span>

          <div className="relative mx-auto w-full max-w-5xl px-4 py-10 sm:px-6 sm:py-16">
            <p className="text-micro uppercase text-text-muted">
              {bandLabel}
              <span aria-hidden="true" className="px-1.5 opacity-60">
                ·
              </span>
              Unit {bandPosition} of {bandUnits.length}
            </p>
            <h1 className="mt-3 max-w-[18ch] font-display text-display text-text" lang="zh-CN">
              {chineseTitle}
            </h1>
            <p className="mt-3 flex flex-wrap items-baseline gap-x-3 text-small text-text-muted">
              {englishTitle ? <span>{englishTitle}</span> : null}
              {!isChinese(unit.subtitle) ? null : (
                <span lang="zh-CN">{unit.subtitle}</span>
              )}
            </p>
            <p className="mt-5 max-w-[64ch] text-lede leading-[1.6] text-text">
              {script.scenario}
            </p>
            <FeedbackFlag
              className="mt-2"
              surface="unit"
              surfaceDetail={`${bandLabel} · unit ${unit.index}`}
              unitId={unit.id}
              prompt={`${unit.title}\n${unit.subtitle}\n${script.scenario}`}
              answer=""
              expected={null}
              label="Flag this unit"
            />

            <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3">
              <Link
                href="#listen"
                className="text-small font-medium text-brand underline underline-offset-4 transition-colors duration-[160ms] hover:text-text"
              >
                Start with the audio lesson
              </Link>
              <UnitCompleteButton unitId={unit.id} />
            </div>

            {/* Three facts, one strip. Dividers instead of three boxes. */}
            <dl className="mt-9 grid grid-cols-3 border-y border-border">
              <div className="py-4 pr-3 sm:pr-6">
                <dt className="text-micro uppercase text-text-muted">Minutes</dt>
                <dd className="mt-1 text-h2 tabular-nums">{minutes}</dd>
              </div>
              <div className="border-l border-border py-4 px-3 sm:px-6">
                <dt className="text-micro uppercase text-text-muted">Words</dt>
                <dd className="mt-1 text-h2 tabular-nums">
                  {numberFormat.format(words.length)}
                </dd>
              </div>
              <div className="border-l border-border py-4 pl-3 sm:pl-6">
                <dt className="text-micro uppercase text-text-muted">Grammar</dt>
                <dd className="mt-1 text-h2 tabular-nums">
                  {numberFormat.format(grammar.length)}
                </dd>
              </div>
            </dl>
          </div>
        </section>

        <div className="mx-auto w-full max-w-5xl px-4 sm:px-6">
          {/* ----------------------------------------------------- listen */}
          <section
            id="listen"
            aria-labelledby="unit-listen-heading"
            className="scroll-mt-20 border-b border-border py-10 sm:py-12"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2
                id="unit-listen-heading"
                className="text-h2 font-semibold text-text"
              >
                Listen
              </h2>
              <p className="text-micro uppercase text-text-muted tabular-nums">
                {clock ?? `${minutes} min`}
              </p>
            </div>
            <p className="mt-2 max-w-[64ch] text-body leading-[1.625] text-text-muted">
              The unit as speech first: every line carries its English, and the
              words stay inside what you have already met.
            </p>
            <article aria-label={`Audio lesson: ${chineseTitle}`} className="mt-6">
              <LessonSessionPlayer script={script} />
            </article>
          </section>

          {/* ------------------------------------------------------- read */}
          {dialogueWithAudio ? (
            <section
              aria-labelledby="unit-read-heading"
              className="border-b border-border py-10 sm:py-12"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2
                  id="unit-read-heading"
                  className="text-h2 font-semibold text-text"
                >
                  Read
                </h2>
                <p className="text-micro uppercase text-text-muted">
                  {dialogueWithAudio.turns.length} lines
                </p>
              </div>
              <p className="mt-2 max-w-[64ch] text-body leading-[1.625] text-text-muted">
                {dialogueWithAudio.setting}
              </p>
              <div className="mt-6">
                <DialogueReader dialogue={dialogueWithAudio} />
              </div>
            </section>
          ) : null}

          {/* ------------------------------------------------------ words */}
          <section
            aria-labelledby="unit-words-heading"
            className="border-b border-border py-10 sm:py-12"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 id="unit-words-heading" className="text-h2 font-semibold text-text">
                Words
              </h2>
              <p className="text-micro uppercase text-text-muted tabular-nums">
                {numberFormat.format(words.length)} words · {bandLabel} unit{" "}
                {unit.index}
              </p>
            </div>

            {words.length > 0 ? (
              <UnitWordList
                words={words.map((word) => ({
                  id: word.id,
                  hanzi: word.hanzi,
                  pinyin: word.pinyin,
                  gloss: word.meanings[0] ?? "",
                }))}
                label={`Words in ${unit.title}`}
              />
            ) : (
              <p className="mt-4 max-w-[64ch] text-body text-text-muted">
                No words have been recorded for this unit yet.
              </p>
            )}
          </section>

          {/* ---------------------------------------------------- grammar */}
          <section
            aria-labelledby="unit-grammar-heading"
            className="border-b border-border py-10 sm:py-12"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2
                id="unit-grammar-heading"
                className="text-h2 font-semibold text-text"
              >
                Grammar
              </h2>
              <p className="text-micro uppercase text-text-muted tabular-nums">
                {numberFormat.format(grammar.length)} points
              </p>
            </div>

            {grammar.length > 0 ? (
              <ul className="mt-4 border-t border-border">
                {grammar.map((point) => {
                  const readable = readableExample(point, metWords);
                  const example = readable ?? point.examples[0] ?? null;
                  const exampleAhead = Boolean(example && !readable);
                  const name = grammarTitle(point.title);
                  const english = point.titleEnglish ?? null;
                  return (
                    <li
                      key={point.id}
                      className="max-w-[64ch] border-b border-border py-6"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                        <h3 className="text-h3 font-semibold text-text">
                          <Link
                            href={`/grammar/${point.id}`}
                            className="underline-offset-4 transition-colors duration-[160ms] hover:text-brand hover:underline"
                          >
                            {english ?? name}
                          </Link>
                          {english ? (
                            <span
                              lang="zh-CN"
                              className="ml-2 text-small font-normal text-text-muted"
                            >
                              {name}
                            </span>
                          ) : null}
                        </h3>
                        <span className="text-micro uppercase text-text-muted">
                          {point.categoryEnglish}
                        </span>
                      </div>

                      {point.explanation ? (
                        <p className="mt-2 text-body leading-[1.625] text-text-muted">
                          {point.explanation}
                        </p>
                      ) : null}

                      <p className="mt-2 text-body leading-[1.625] text-text">
                        <span className="text-micro uppercase text-text-muted">
                          Pattern{" "}
                        </span>
                        <span lang="zh-CN">{point.pattern ?? "Not listed"}</span>
                      </p>

                      {example ? (
                        <>
                          <p className="mt-1.5 text-body leading-[1.625] text-text">
                            <span className="text-micro uppercase text-text-muted">
                              Example{" "}
                            </span>
                            <span lang="zh-CN">{example.zh}</span>
                            {example.en ? (
                              <span className="text-text-muted">
                                {" "}
                                ({example.en})
                              </span>
                            ) : null}
                          </p>
                          {exampleAhead ? (
                            <p className="mt-1 text-small text-text-muted">
                              This example uses words from later units.
                            </p>
                          ) : null}
                        </>
                      ) : null}

                      <Link
                        href={`/grammar/${point.id}`}
                        className="mt-3 inline-block text-small font-medium text-brand underline underline-offset-4 transition-colors duration-[160ms] hover:text-text"
                      >
                        Read this point →
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-4 max-w-[64ch] text-body text-text-muted">
                No grammar points have been recorded for this unit yet.
              </p>
            )}
          </section>

          {/* --------------------------------------------------- practice */}
          <section
            aria-labelledby="unit-practice-heading"
            className="border-b border-border py-10 sm:py-12"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2
                id="unit-practice-heading"
                className="text-h2 font-semibold text-text"
              >
                Practice this unit
              </h2>
              <p className="text-micro uppercase text-text-muted">{bandLabel}</p>
            </div>
            <p className="mt-2 max-w-[64ch] text-body leading-[1.625] text-text-muted">
              Drills stay inside {bandLabel} vocabulary. The tone drill is aimed at
              the tones that actually appear in these words; sentence building and
              listening draw on the whole band, so they can include words from
              units you have not reached yet — every prompt carries its English.
            </p>
            {unit.band === 1 && unit.index === 1 ? (
              <p className="mt-3 max-w-[64ch] border-l-2 border-brand pl-4 text-body leading-[1.625] text-text">
                Never heard the tones?{" "}
                <Link
                  href="/drills/tone/first"
                  className="font-medium text-brand underline underline-offset-4 transition-colors duration-[160ms] hover:text-text"
                >
                  The six-minute first-tones lesson
                </Link>{" "}
                comes before this unit, not after it. Every word below depends on
                it.
              </p>
            ) : null}

            <div className="mt-6 grid grid-cols-1 sm:grid-cols-3">
              <Link
                href={`/drills/tone?band=${unit.band}&focus=${toneFocus}`}
                className="group border-b border-border py-5 transition-colors duration-[160ms] hover:text-brand sm:border-b-0 sm:border-l sm:border-border sm:pl-5 sm:first:border-l-0 sm:first:pl-0"
              >
                <span className="block text-body font-medium text-text transition-colors duration-[160ms] group-hover:text-brand">
                  Tone drill
                </span>
                <span className="mt-1 block text-small leading-snug text-text-muted">
                  Tones {unitTones.join(", ")} — hear the difference and label it.
                </span>
              </Link>
              <Link
                href={`/drills/grammar?band=${unit.band}`}
                className="group border-b border-border py-5 transition-colors duration-[160ms] hover:text-brand sm:border-b-0 sm:border-l sm:border-border sm:pl-5 sm:first:border-l-0 sm:first:pl-0"
              >
                <span className="block text-body font-medium text-text transition-colors duration-[160ms] group-hover:text-brand">
                  Sentence building
                </span>
                <span className="mt-1 block text-small leading-snug text-text-muted">
                  Put {bandLabel} sentences back in order.
                </span>
              </Link>
              <Link
                href={`/drills/listening?band=${unit.band}`}
                className="group border-b border-border py-5 transition-colors duration-[160ms] hover:text-brand sm:border-b-0 sm:border-l sm:border-border sm:pl-5 sm:first:border-l-0 sm:first:pl-0"
              >
                <span className="block text-body font-medium text-text transition-colors duration-[160ms] group-hover:text-brand">
                  Listening
                </span>
                <span className="mt-1 block text-small leading-snug text-text-muted">
                  Understand lines from {bandLabel} dialogues.
                </span>
              </Link>
            </div>
          </section>

          {/* ------------------------------------------ where to go next */}
          <nav aria-label="Unit navigation" className="py-10 sm:py-12">
            <div className="flex flex-col gap-6 sm:flex-row sm:items-baseline sm:justify-between">
              {previousUnit ? (
                <Link
                  href={`/hsk/unit/${previousUnit.id}`}
                  className="group min-w-0 text-left"
                >
                  <span className="block text-micro uppercase text-text-muted">
                    Previous unit
                  </span>
                  <span className="mt-1 block truncate text-body text-text transition-colors duration-[160ms] group-hover:text-brand">
                    <span lang="zh-CN">
                      {isChinese(previousUnit.title)
                        ? previousUnit.title
                        : previousUnit.subtitle}
                    </span>
                    <span className="text-text-muted">
                      {" "}
                      · {previousUnit.index}
                    </span>
                  </span>
                </Link>
              ) : (
                <Link href={`/hsk/${bandSlug(unit.band)}`} className="group">
                  <span className="block text-micro uppercase text-text-muted">
                    Start here
                  </span>
                  <span className="mt-1 block text-body text-text transition-colors duration-[160ms] group-hover:text-brand">
                    All {bandLabel} units
                  </span>
                </Link>
              )}

              <Link
                href={`/hsk/${bandSlug(unit.band)}`}
                className="shrink-0 text-small text-text-muted underline underline-offset-4 transition-colors duration-[160ms] hover:text-text"
              >
                {bandLabel} contents
              </Link>

              {nextUnit ? (
                <Link
                  href={`/hsk/unit/${nextUnit.id}`}
                  className="group min-w-0 text-left sm:text-right"
                >
                  <span className="block text-micro uppercase text-text-muted">
                    Next unit
                  </span>
                  <span className="mt-1 block truncate text-body text-text transition-colors duration-[160ms] group-hover:text-brand">
                    <span lang="zh-CN">
                      {isChinese(nextUnit.title)
                        ? nextUnit.title
                        : nextUnit.subtitle}
                    </span>
                    <span className="text-text-muted"> · {nextUnit.index}</span>
                  </span>
                </Link>
              ) : (
                <Link
                  href={`/hsk/${bandSlug(unit.band)}`}
                  className="group sm:text-right"
                >
                  <span className="block text-micro uppercase text-text-muted">
                    End of band
                  </span>
                  <span className="mt-1 block text-body text-text transition-colors duration-[160ms] group-hover:text-brand">
                    Back to {bandLabel}
                  </span>
                </Link>
              )}
            </div>

            <p className="mt-8 text-micro uppercase text-text-muted tabular-nums">
              Unit {curriculumPosition} of {curriculumTotal} in the curriculum
            </p>
          </nav>
        </div>
      </div>
    </MotionProvider>
  );
}
