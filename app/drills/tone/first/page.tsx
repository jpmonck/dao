import Link from "next/link";
import type { Metadata } from "next";

import { FirstTones } from "@/components/pronounce/FirstTones";
import { FeedbackFlag } from "@/components/feedback/FeedbackFlag";
import {
  loadToneVoiceManifest,
  toneVoiceTalkers,
} from "@/lib/audio/tone-voices";
import type { FirstTone, FirstToneWord } from "@/lib/pronunciation/first-tones";
import { MainNav } from "@/components/layout/main-nav";
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: "The four tones · Dao",
  description:
    "Your first six minutes of Mandarin: one syllable, four meanings, four pitched contours, recorded in six human voices. Hear them, say them, then tell two apart and four apart.",
};

/** The lesson is built on one syllable that has all four tones as real words. */
const PREFERRED = "ma";

/**
 * First sounds.
 *
 * A beginner cannot be dropped into tone identification: every option is a
 * guess and the score measures luck. This page teaches the set first, then
 * grades it in two rungs, and it refuses to fall back to a synthesized voice —
 * that would be a different test with a different answer key.
 *
 * Static: the manifest is build-time content, so the page ships as HTML with the
 * clips referenced by URL.
 */
export default function FirstTonesPage() {
  const manifest = loadToneVoiceManifest();
  const talkers = toneVoiceTalkers(manifest);
  const syllable =
    manifest.syllables.find((entry) => entry.plain === PREFERRED && entry.words.length === 4) ??
    manifest.syllables.find((entry) => entry.words.length === 4) ??
    null;

  const words: FirstToneWord[] = syllable
    ? syllable.words.map((word) => ({
        tone: word.tone,
        hanzi: word.hanzi,
        pinyin: word.pinyin,
        gloss: word.gloss,
        clips: talkers.flatMap((talker) => {
          const clip = word.audio[talker];
          const label = manifest.talkers[talker]?.label ?? talker;
          return clip ? [{ file: clip.file, talker, talkerLabel: label }] : [];
        }),
      }))
    : [];

  const clipCount = words.reduce((total, word) => total + word.clips.length, 0);

  return (
    <main className={`min-h-screen bg-background text-foreground ${displaySerif.variable}`}>
      <MainNav />
      <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            <li>
              <Link
                href="/hsk"
                className="rounded-chip underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                HSK spine
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li>
              <Link
                href="/drills/tone?band=1"
                className="rounded-chip underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Tone drills
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="font-medium text-foreground">
              First tones
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-2xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Day one · about six minutes
          </p>
          <h1 className="font-display text-display">
            The four tones, before the first word
          </h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            Everything else in Mandarin is built on this. A tone learned wrong is paid
            for again on every word that contains it, and there are no tones that are
            optional. So this comes first: hear the set, copy each shape, then prove you
            can tell them apart.
          </p>
          <p className="text-sm leading-relaxed text-muted-foreground">
            No account, no microphone. The clips are recorded human voices —{" "}
            {talkers.length} of them — because a tone you can only hear in one voice is
            one you will lose the first time someone else speaks.{" "}
            {clipCount > 0 ? `${clipCount} clips are loaded for this lesson.` : null}
          </p>
          <FeedbackFlag
            surface="drill"
            surfaceDetail="First tones · day one"
            exerciseId="first-tones"
            prompt="First tones: hear 妈 麻 马 骂 in four tones, copy each contour, then tell two and four apart."
            answer={null}
            expected="Four tones: mā (1, high flat), má (2, rising), mǎ (3, low then rise), mà (4, sharp fall)."
            label="Flag this drill"
          />
        </header>

        <section aria-labelledby="lesson-heading" className="mt-8">
          <h2 id="lesson-heading" className="sr-only">
            First tones lesson
          </h2>
          <FirstTones
            words={words}
            syllable={syllable ? syllable.plain : PREFERRED}
            clipCount={clipCount}
          />
        </section>

        <section aria-labelledby="next-heading" className="mt-10 border-t border-border pt-6">
          <h2 id="next-heading" className="text-lg font-semibold">
            After this
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            Unit 1 uses five words that are almost nothing but tone:{" "}
            <span lang="zh-CN">我</span>, <span lang="zh-CN">你</span>,{" "}
            <span lang="zh-CN">是</span>, <span lang="zh-CN">好</span>,{" "}
            <span lang="zh-CN">吗</span>. If the four contours are still blurring
            together, repeat the ear stage now — it is cheaper than relearning every
            word later. If they are clear, start the unit.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href="/hsk/unit/hsk1-u001"
              className="inline-flex items-center justify-center rounded-chip bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Unit 1: 你叫什么名字 →
            </Link>
            <Link
              href="/drills/tone?band=1"
              className="inline-flex items-center justify-center rounded-chip border border-border bg-background px-3 py-2 text-sm font-medium transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Tone drills with HSK 1 words
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
