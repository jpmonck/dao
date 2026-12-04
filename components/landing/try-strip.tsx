import type { ReactNode } from 'react';
import Link from 'next/link';

import { ToneContrast } from '@/components/landing/tone-contrast';
import {
  landingDecomposition,
  landingDialogue,
  landingTones,
} from '@/lib/landing/try-content';

/**
 * Three things you can actually do, shown with actual content.
 *
 * This replaced four identical icon tiles whose only distinguishing feature was
 * a paragraph. The complaint was fair: four rounded squares with a lucide icon
 * and a paragraph is the default shape of a generated marketing page, and it
 * said nothing a competitor could not say.
 *
 * So each column is a different *thing*, carrying real material read from the
 * same files the drills read:
 *
 *  - the four tones of 妈 on real recorded audio, which is the one claim the
 *    product makes that is worth hearing;
 *  - two turns of a real band-1 dialogue, with the pinyin and English the app
 *    shows;
 *  - the decomposition of 好 into 女 and 子, from the character graph.
 *
 * Everything is resolved at build time on the server, by `lib/landing/try-content`
 * (which is where the fallbacks and their tests live). Nothing here is a
 * mock-up, and nothing here invents a feature: each column links to the page
 * that does the full version.
 */

export function TryStrip() {
  const tones = landingTones();
  const reading = landingDialogue();
  const graph = landingDecomposition();

  const columns: ReactNode[] = [];

  if (tones.length > 0) {
    columns.push(
      <div key="tone">
        <p className="text-micro uppercase text-text-muted">Tone, by ear</p>
        <p className="mt-2 text-small leading-relaxed text-text-muted">
          One syllable, four words. Press each one — this is the whole
          difficulty of Chinese in eight seconds.
        </p>
        <div className="mt-3">
          <ToneContrast rows={tones} />
        </div>
        <Link
          href="/drills/tones"
          className="mt-2 inline-block text-small font-medium text-brand hover:underline"
        >
          Full tone drill →
        </Link>
      </div>,
    );
  }

  if (reading) {
    columns.push(
      <div key="read">
        <p className="text-micro uppercase text-text-muted">
          A real dialogue, band 1
        </p>
        <p className="mt-2 text-small leading-relaxed text-text-muted">
          Every word in it has already been taught by the time it appears.
        </p>
        <ul className="mt-3 divide-y divide-border">
          {reading.turns.slice(0, 3).map((turn, index) => (
            <li key={`${turn.speaker}-${index}`} className="py-2.5">
              <div className="flex items-baseline gap-2.5">
                <span className="w-3 shrink-0 text-micro uppercase text-text-muted">
                  {turn.speaker}
                </span>
                <div className="min-w-0">
                  <p lang="zh-CN" className="text-body leading-snug">
                    {turn.hanzi}
                  </p>
                  <p className="text-caption leading-tight text-text-muted">
                    {turn.pinyin}
                  </p>
                  <p className="text-caption leading-tight text-text-muted">
                    {turn.en}
                  </p>
                </div>
              </div>
            </li>
          ))}
        </ul>
        <Link
          href={`/read/${reading.id}`}
          className="mt-2 inline-block text-small font-medium text-brand hover:underline"
        >
          Read it with audio →
        </Link>
      </div>,
    );
  }

  if (graph) {
    columns.push(
      <div key="write">
        <p className="text-micro uppercase text-text-muted">
          How a character is built
        </p>
        <p className="mt-2 text-small leading-relaxed text-text-muted">
          好 is not a picture of a thing. It is a woman and a son written next to
          each other.
        </p>
        <div className="mt-3 flex items-center gap-4">
          <span lang="zh-CN" className="font-display text-5xl leading-none text-text">
            好
          </span>
          <span aria-hidden="true" className="text-h3 text-text-muted">
            =
          </span>
          <span className="flex items-baseline gap-3">
            {graph.components.map((part) => (
              <span key={part.char} className="text-center">
                <span
                  lang="zh-CN"
                  className="block font-display text-3xl leading-none text-text"
                >
                  {part.char}
                </span>
                <span className="mt-1 block text-caption leading-tight text-text-muted">
                  {part.pinyin}
                </span>
                <span className="block text-caption leading-tight text-text-muted">
                  {part.gloss}
                </span>
              </span>
            ))}
          </span>
        </div>
        <p className="mt-3 text-caption leading-relaxed text-text-muted">
          {graph.gloss ? `“${graph.gloss}”` : null}
        </p>
        <Link
          href={`/characters/${encodeURIComponent('好')}`}
          className="mt-2 inline-block text-small font-medium text-brand hover:underline"
        >
          Every character, broken down →
        </Link>
      </div>,
    );
  }

  if (columns.length === 0) return null;

  return (
    <section aria-labelledby="try-heading" className="border-y border-border">
      <div className="container mx-auto px-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2 py-6">
          <h2 id="try-heading" className="text-h3">
            Start with any of these
          </h2>
          <p className="text-caption text-text-muted">
            No account, no sign-up, nothing to install.
          </p>
        </div>

        {/*
          Columns are ruled rather than carded. Three rounded panels would put us
          back where we started, and a rule between things is the older and
          quieter way to say "these are separate".
        */}
        <div className="grid gap-x-10 border-t border-border pb-10 pt-8 lg:grid-cols-3">
          {columns.map((column, index) => (
            <div
              key={index}
              className={
                index === 0
                  ? undefined
                  : 'mt-8 border-t border-border pt-8 lg:mt-0 lg:border-l lg:border-t-0 lg:pl-10 lg:pt-0'
              }
            >
              {column}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
