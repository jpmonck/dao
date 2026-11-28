import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { exampleCoverage } from "@/lib/drills/grammar";
import { WeaknessSummary } from "@/components/drills/WeaknessSummary";
import { listeningCoverage } from "@/lib/drills/listening";
import { toneVoiceCoverage } from "@/lib/drills/tone-voices";
import { dictationCoverage } from "@/lib/drills/dictation";
import { decomposeCoverage, readCoverage } from "@/lib/drills/script";
import { vocabCorpusSize, vocabCoverage } from "@/lib/drills/vocab";
import { buildMinimalPairIndex, getMinimalPairStats } from "@/lib/drills/minimal-pairs";
import { readingReadiness } from "@/lib/reading/passages";
import { complementKindCounts } from "@/lib/drills/complements";

export const metadata: Metadata = {
  title: "Drills · Dao",
  description:
    "Short, targeted practice: tone minimal pairs, listening, dictation, and HSK grammar exercises.",
};

const BANDS = [1, 2, 3, 4, 5, 6, 7] as const;

function bandLabel(band: number) {
  return band === 7 ? "HSK 7-9" : `HSK ${band}`;
}

/**
 * Drill hub.
 *
 * Both drills are generated from the official corpus, so the counts on this
 * page are measured, not promised.
 */
export default function DrillsPage() {
  const tone = getMinimalPairStats(buildMinimalPairIndex());
  const grammar = BANDS.map((band) => exampleCoverage(band));
  const toneVoices = toneVoiceCoverage();
  const grammarTotal = grammar.reduce((total, coverage) => total + coverage.usableExamples, 0);
  const listening = BANDS.map((band) => listeningCoverage(band));
  const listeningLines = listening.reduce((total, coverage) => total + coverage.lines, 0);
  const reading = readingReadiness();
  const complements = complementKindCounts();
  const dictationLines = BANDS.map((band) => dictationCoverage(band).lines).reduce(
    (total, lines) => total + lines,
    0,
  );
  // Every band at once: the hub states the size of the pool, not one band's share.
  const characterPool = BANDS.reduce((sum, entry) => sum + readCoverage(entry).pool, 0);
  const decompose = decomposeCoverage();
  // The widest level states the pool; anything narrower is a subset of it.
  const vocabTotal = vocabCoverage(9000).pool;
  const vocabCorpus = vocabCorpusSize();

  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <h1 className="text-2xl font-semibold">Drills</h1>
      <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
        Short sets you can finish in a few minutes. Every prompt comes from the HSK corpus, not from a
        generated example.
      </p>
      <p className="mt-3 text-sm">
        Not sure which one to open?{" "}
        <Link href="/plan" className="font-medium text-blue-700 underline underline-offset-4 dark:text-blue-400">
          Let today&apos;s plan choose
        </Link>{" "}
        — it reads your placement and this browser&apos;s drill evidence.
      </p>

      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <section className="rounded-xl border p-5 dark:border-slate-800">
          <h2 className="text-base font-semibold">Tone pairs</h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            Same syllable, different tone: wǎn against wán. Then the same idea across two syllables, where
            sequences and sandhi actually bite. High-variability training, one contrast at a time.
          </p>
          <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
            {tone.bySyllables["1"]?.buckets ?? 0} single-tone and{" "}
            {tone.bySyllables["2"]?.buckets ?? 0} two-syllable contrasts across {tone.itemCount}{" "}
            characters and words.
          </p>
          <Link
            href="/drills/tone"
            className="mt-4 inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Start tone drills
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </section>

        <section className="rounded-xl border p-5 dark:border-slate-800">
          <h2 className="text-base font-semibold">Tones across voices</h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            One syllable, four tones on offer, six recorded voices you have not met.
            The milestone asks for 80% on exactly this; the tone-pair drill cannot
            stand in for it, because two options leave a coin toss looking like skill.
          </p>
          <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
            {toneVoices.ready
              ? `${toneVoices.syllables} syllables x 4 tones across ${toneVoices.talkers} recorded voices.`
              : "The recorded tone clips are not in this build."}
          </p>
          <Link
            href="/drills/tones"
            className="mt-4 inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Start tone talkers
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </section>

        <section className="rounded-xl border p-5 dark:border-slate-800">
          <h2 className="text-base font-semibold">Grammar</h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            Fill the blank, reorder the clause, or translate the sentence. Built only from the official
            example sentences for each point.
          </p>
          <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
            {grammarTotal} usable official examples across {grammar.length} bands.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href="/drills/grammar"
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              Start grammar drills
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <Link
              href="/grammar"
              className="inline-flex items-center rounded-lg border px-3 py-1.5 text-sm font-medium dark:border-slate-700"
            >
              Browse the grammar reference
            </Link>
          </div>
        </section>

        <section className="rounded-xl border p-5 dark:border-slate-800">
          <h2 className="text-base font-semibold">把 and 被</h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            Fifteen ordinary sentences, each with four renderings: one grammatical, three failing
            in the ways the construction actually fails — marker in the wrong place, a verb with no
            endpoint, doer and object swapped.
          </p>
          <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
            15 items across 5 failure modes. Choosing a rendering is not converting one, and the
            page says so.
          </p>
          <Link
            href="/drills/bei"
            className="mt-4 inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Start 把/被 drill
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </section>

        <section className="rounded-xl border p-5 dark:border-slate-800">
          <h2 className="text-base font-semibold">Say it</h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            Read a line aloud and let the browser transcribe you. It tests intelligibility, not
            tone accuracy, and says so — a recogniser that turns your sentence into the right
            characters is roughly what a patient listener does.
          </p>
          <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
            Chromium browsers only; the audio goes to the browser vendor to be transcribed.
          </p>
          <Link
            href="/drills/speaking"
            className="mt-4 inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Start speaking drills
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </section>

        <section className="rounded-xl border p-5 dark:border-slate-800">
          <h2 className="text-base font-semibold">Characters</h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            Read a character for its sound and its sense, or take one you have never seen apart
            into the part that carries the meaning and the part that carries the sound. Recognition
            and composition are different skills and fail differently.
          </p>
          <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
            {characterPool.toLocaleString("en")} characters to read; {decompose.pool.toLocaleString("en")}{" "}
            with a named meaning part to take apart, {decompose.withSound.toLocaleString("en")} of
            them with a sound cue worth asking about.
          </p>
          <Link
            href="/drills/characters"
            className="mt-4 inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Start character drills
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </section>

        <section className="rounded-xl border p-5 dark:border-slate-800">
          <h2 className="text-base font-semibold">Vocabulary size</h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            How many words you recognise, estimated from a sample across the frequency order rather
            than claimed from a checklist. Four options per word, corrected for guessing, with the
            error stated — because a word count is the easiest number to invent.
          </p>
          <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
            {vocabTotal.toLocaleString("en")} words can be sampled, from {vocabCorpus.toLocaleString("en")}{" "}
            with a frequency rank.
          </p>
          <Link
            href="/drills/vocabulary"
            className="mt-4 inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Estimate your vocabulary
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </section>

        <section className="rounded-xl border p-5 dark:border-slate-800">
          <h2 className="text-base font-semibold">文言 in a modern essay</h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            A newspaper column that quotes classical patterns the way columnists do, then ten
            questions on what each one does. Every wrong option is the modern reading of the
            character.
          </p>
          <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
            Milestone grammar.formal: nine of ten is recorded as met. Writing classical prose is not
            tested; reading it inside modern writing is.
          </p>
          <Link
            href="/drills/essay"
            className="mt-4 inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Read the essay
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </section>

        <section className="rounded-xl border p-5 dark:border-slate-800">
          <h2 className="text-base font-semibold">Count the syllables</h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            Half a minute of natural-speed speech in six segments, played as often as you like. Type
            the syllable count for each; the bar is the summed error over the whole clip.
          </p>
          <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
            Milestone sound.fast-speech: a thirty-second clip matched within 10%. Shadowing cannot be
            recorded, so this tests the counting half — where segmentation fails first.
          </p>
          <Link
            href="/drills/fast-speech"
            className="mt-4 inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Count syllables
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </section>

        <section className="rounded-xl border p-5 dark:border-slate-800">
          <h2 className="text-base font-semibold">A news report</h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            Four hundred characters of reportage with no glossary, then ten questions on it with the
            text off the screen. The facts are asked directly because a summary cannot be graded in a
            browser.
          </p>
          <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
            Milestone reading.news: nine of ten is recorded as met, six or fewer as failed. A pass is
            proof the report was understood, not that a summary would be well made.
          </p>
          <Link
            href="/drills/report"
            className="mt-4 inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Read a report
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </section>

        <section className="rounded-xl border p-5 dark:border-slate-800">
          <h2 className="text-base font-semibold">Two people talking</h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            A three-and-a-half-minute conversation between two speakers at natural speed, nothing
            repeated, no transcript, then ten questions on what was said.
          </p>
          <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
            Milestone listening.dialogue: 80% of the points captured, so eight of ten. Six or seven is
            not judged; five or fewer is recorded as failed.
          </p>
          <Link
            href="/drills/podcast"
            className="mt-4 inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Follow a conversation
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </section>

        <section className="rounded-xl border p-5 dark:border-slate-800">
          <h2 className="text-base font-semibold">Fifty idioms</h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            Fifty four-character idioms, each taken out of the sentence that needs it, with three more
            idioms from the same meaning neighbourhood offered in its place. Answering shows the gloss
            and the whole sentence.
          </p>
          <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
            Milestone culture.chengyu-50: fail-only. Twenty or fewer of fifty is at chance and is
            recorded as a failure; anything better writes nothing, because recognising an idiom is not
            using it and the milestone is about use.
          </p>
          <Link
            href="/drills/idioms"
            className="mt-4 inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Open the bank
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </section>

        <section className="rounded-xl border p-5 dark:border-slate-800">
          <h2 className="text-base font-semibold">A page of prose</h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            Half a page of literary Chinese with no glossary, then 34 characters from its rare end
            asked by pronunciation and 8 words asked by sense. This is the test the character curve
            runs out on.
          </p>
          <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
            Milestone script.char-3500: a page read with under 3% unknown characters. The sample is
            all band 6-7 characters, and 30 of 34 converts back to about 2.3% of the page.
          </p>
          <Link
            href="/drills/prose"
            className="mt-4 inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Read a page
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </section>

        <section className="rounded-xl border p-5 dark:border-slate-800">
          <h2 className="text-base font-semibold">News bulletin</h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            A two-minute bulletin read straight through at natural speed, then six questions. No
            transcript while you listen, and the questions are in English so this stays a listening
            test rather than a reading one.
          </p>
          <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
            Milestone listening.news: five of six is recorded as met, two or fewer as failed. The
            voice is synthesised, so a pass is about following fast news content, not live radio.
          </p>
          <Link
            href="/drills/news-listening"
            className="mt-4 inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Listen to a bulletin
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </section>

        <section className="rounded-xl border p-5 dark:border-slate-800">
          <h2 className="text-base font-semibold">Connected-speech tones</h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            Twelve eight-syllable phrases at natural speed. Hear one and pick the tone sequence you
            heard from four candidates that each differ in a single syllable — so the only way through
            is to hear all eight.
          </p>
          <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
            Milestone sound.connected-speech. Third-tone sandhi and the 一/不 shifts are deliberately
            absent, so this can rule the milestone out and never clear it.
          </p>
          <Link
            href="/drills/tones-connected"
            className="mt-4 inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Practise connected-speech tones
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </section>

        <section className="rounded-xl border p-5 dark:border-slate-800">
          <h2 className="text-base font-semibold">Unseen news</h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            Read a 150-character news report you have not met anywhere in the app, then answer
            twenty questions on how its characters are pronounced and ten on what its compounds
            mean. Both are four-way, so the bar cannot be reached by guessing.
          </p>
          <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
            Milestone script.char-1800: 95% of characters recognised, 80% of compounds glossed. This
            is the one script measurement that can pass as well as fail.
          </p>
          <Link
            href="/drills/news"
            className="mt-4 inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Read unseen news
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </section>

        <section className="rounded-xl border p-5 dark:border-slate-800">
          <h2 className="text-base font-semibold">Complements</h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            Fifteen sentences rewritten with the right complement: what happened as a result, which
            way it went, or whether it could be done at all. Each distractor is a different way
            complements fail, so a wrong answer names the misconception rather than just scoring it.
          </p>
          <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
            {complements.result} result · {complements.direction} direction · {complements.potential}{" "}
            potential. Choosing a rewrite can rule the milestone out; it cannot clear it.
          </p>
          <Link
            href="/drills/complements"
            className="mt-4 inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Practise complements
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </section>

        <section className="rounded-xl border p-5 dark:border-slate-800">
          <h2 className="text-base font-semibold">Timed reading</h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            A graded passage of at least 300 characters, a clock you stop yourself, then ten
            questions about it. Speed and comprehension are checked together, because either
            one alone is easy to claim.
          </p>
          <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
            {reading.usable.length} {reading.usable.length === 1 ? "passage" : "passages"} clear
            the 300-character bar; the longest is {reading.longest}.
          </p>
          <Link
            href="/drills/reading"
            className="mt-4 inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Start a timed passage
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </section>

        <section className="rounded-xl border p-5 dark:border-slate-800">
          <h2 className="text-base font-semibold">Dictation</h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            Hear a line, write it in characters, and find out which of two things went wrong:
            you heard something different, or you heard it and could not spell it. The second
            is the one a percentage always hides.
          </p>
          <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
            {dictationLines} lines can be dictated, from 3 characters up.
          </p>
          <Link
            href="/drills/dictation"
            className="mt-4 inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Start dictation
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </section>

        <section className="rounded-xl border p-5 dark:border-slate-800">
          <h2 className="text-base font-semibold">Listening</h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            Hear a line from an authored dialogue and choose what it meant, or read the
            meaning and choose the Chinese. Connected speech, not word lists.
          </p>
          <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
            {listeningLines} authored dialogue lines across {listening.length} bands.
          </p>
          <Link
            href="/drills/listening"
            className="mt-4 inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Start listening drills
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </section>
      </div>

      <WeaknessSummary />

      <h2 className="mt-10 text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
        Coverage by band
      </h2>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b text-xs uppercase tracking-wide text-gray-500 dark:border-slate-800 dark:text-gray-400">
            <tr>
              <th scope="col" className="py-2 pr-4 font-medium">
                Band
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Points
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Usable examples
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Cloze
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Order
              </th>
              <th scope="col" className="py-2 font-medium">
                Translate
              </th>
            </tr>
          </thead>
          <tbody>
            {grammar.map((coverage) => (
              <tr key={coverage.band} className="border-b last:border-0 dark:border-slate-800">
                <th scope="row" className="py-2 pr-4 font-medium">
                  <Link className="underline-offset-4 hover:underline" href={`/drills/grammar?band=${coverage.band}`}>
                    {bandLabel(coverage.band)}
                  </Link>
                </th>
                <td className="py-2 pr-4 tabular-nums text-gray-600 dark:text-gray-400">
                  {coverage.grammarPoints}
                </td>
                <td className="py-2 pr-4 tabular-nums text-gray-600 dark:text-gray-400">
                  {coverage.usableExamples}
                </td>
                <td className="py-2 pr-4 tabular-nums text-gray-600 dark:text-gray-400">
                  {coverage.capable.cloze}
                </td>
                <td className="py-2 pr-4 tabular-nums text-gray-600 dark:text-gray-400">
                  {coverage.capable.order}
                </td>
                <td className="py-2 tabular-nums text-gray-600 dark:text-gray-400">
                  {coverage.capable.translate}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
