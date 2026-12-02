'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';

import { AddToDeck } from '@/components/reading/AddToDeck';
import { FinishReading } from '@/components/reading/FinishReading';
import { FeedbackFlag } from '@/components/feedback/FeedbackFlag';
import {
  ReadingAudioBar,
  SentenceAudioButton,
  useReadingAudio,
} from '@/components/reading/ReadingAudio';
import { COVERAGE_COPY, type ReadingTokenView, type ReadingView } from '@/lib/reading/shared';
import { isChineseText } from '@/lib/content/pinyin';

/**
 * One text, read at a chosen band.
 *
 * Known words are plain. Unknown words are marked and carry their pinyin and
 * gloss on tap, because stopping to look a word up in another tab is what breaks
 * reading, and the whole point of levelling text is that you rarely have to.
 *
 * The pinyin and the English are behind toggles on purpose. Reading Chinese with
 * pinyin above every line is reading pinyin; the default is the characters.
 */

function Token({ token, reveal }: { token: ReadingTokenView; reveal: boolean }) {
  const [open, setOpen] = useState(false);
  if (token.kind === 'other') return <span>{token.text}</span>;
  if (token.kind === 'name') {
    // A name is not vocabulary. Marking it like an unknown word would send a
    // beginner off to memorise 高 as "high" when it is simply someone's name.
 return (
 <span className="relative inline-block">
 <button
 onClick={() => setOpen((shown) => !shown)}
 className="rounded-chip border-b border-dashed border-muted-foreground/50 hover:bg-muted"
 >
 {token.text}
 </button>
 {(open || reveal) && (token.pinyin || token.gloss) && (
 <span className="absolute left-0 top-full z-10 mt-1 w-max max-w-[16rem] rounded-chip border border-border bg-card px-2 py-1 text-xs shadow-panel">
 {token.pinyin && <span className="block font-medium">{token.pinyin}</span>}
 {token.gloss && <span className="block text-muted-foreground">{token.gloss}</span>}
 </span>
 )}
 </span>
 );
 }
 if (token.known) return <span>{token.text}</span>;
 return (
 <span className="relative inline-block">
 <button
 onClick={() => setOpen((shown) => !shown)}
 className="rounded-chip bg-warning/60 px-0.5 text-foreground underline decoration-warning decoration-dotted underline-offset-4 hover:bg-warning/10"
 >
 {token.text}
 </button>
 {(open || reveal) && (token.pinyin || token.gloss) && (
 <span className="absolute left-0 top-full z-10 mt-1 w-max max-w-[16rem] rounded-chip border border-border bg-card px-2 py-1 text-xs shadow-panel">
 {token.pinyin && <span className="block font-medium">{token.pinyin}</span>}
 {token.gloss && <span className="block text-muted-foreground">{token.gloss}</span>}
 </span>
 )}
 </span>
 );
}
export function ReadingText({ view, band }: { view: ReadingView; band: number }) {
 const [showPinyin, setShowPinyin] = useState(false);
 const [showEnglish, setShowEnglish] = useState(false);
 const [revealAll, setRevealAll] = useState(false);
 const fit = view.coverage.fit;
 const unknown = useMemo(() => view.glossary, [view.glossary]);
 const percent = (view.coverage.ratio * 100).toFixed(1);
  const prose = view.text.format === 'prose';
  const hasPinyin = view.turns.some((turn) => turn.pinyin.trim().length > 0);
  const audioSentences = useMemo(
    () => view.turns.flatMap((turn) => turn.sentences ?? []),
    [view.turns],
  );
  const audio = useReadingAudio(audioSentences);
 const characters = [...view.text.turns.map((turn) => turn.hanzi).join('')].filter((character) =>
   /[\u4e00-\u9fff]/.test(character),
 ).length;
 return (
 <article className="rounded-panel border border-border bg-card">
 <header className="border-b border-border p-5">
 <div className="flex flex-wrap items-start justify-between gap-3">
 <div>
 <h1
 lang={isChineseText(view.text.title) ? "zh-CN" : undefined}
 className="text-2xl font-semibold tracking-tight"
 >
 {view.text.title}
 </h1>
 <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted-foreground">
 {view.text.setting}
 </p>
 </div>
 <span className="rounded-chip border border-border px-2 py-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
 {percent}% known at HSK {band}
 </span>
 </div>
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{COVERAGE_COPY[fit].note}</p>
        <FeedbackFlag
          className="mt-1"
          surface="reading"
          surfaceDetail={`HSK ${band} · reading item`}
          readingItemId={view.text.id}
          prompt={`${view.text.title}\n${view.text.setting}`}
          answer=""
          expected={null}
          label="Flag this text"
        />
 <div className="mt-4 flex flex-wrap gap-2">
          {hasPinyin && (
          <button
 onClick={() => setShowPinyin((shown) => !shown)}
 aria-pressed={showPinyin}
 className={`rounded-chip border px-2.5 py-1 text-xs font-medium ${
 showPinyin ?'border-primary bg-primary text-primary-foreground' : 'border-border hover:bg-muted'
            }`}
          >
            Pinyin
          </button>
          )}
          <button
            onClick={() => setShowEnglish((shown) => !shown)}
            aria-pressed={showEnglish}
            className={`rounded-chip border px-2.5 py-1 text-xs font-medium ${
              showEnglish ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:bg-muted'
            }`}
          >
            English
          </button>
          {unknown.length > 0 && (
            <button
              onClick={() => setRevealAll((shown) => !shown)}
              aria-pressed={revealAll}
              className={`rounded-chip border px-2.5 py-1 text-xs font-medium ${
                revealAll ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:bg-muted'
              }`}
            >
              {revealAll ? 'Hide' : 'Show'} meanings
            </button>
          )}
        </div>
      </header>

      <div className="space-y-4 p-5">
        {view.audio && audioSentences.length > 0 ? (
          <ReadingAudioBar
            label={view.audio.label}
            sentences={audioSentences}
            missing={view.audio.missing}
            controller={audio}
          />
        ) : null}
        {view.turns.map((turn, index) => (
          <div key={`${turn.speaker}-${index}`} className="space-y-1">
            <p className="text-lg leading-loose" lang="zh-CN">
              {!prose && (
                <span className="mr-2 select-none text-xs font-medium text-muted-foreground">
                  {turn.speaker}
                </span>
              )}
              {turn.sentences && turn.sentences.length > 0
                ? turn.sentences.map((sentence) => (
                    <span key={sentence.index}>
                      {sentence.tokens.map((token, tokenIndex) => (
                        <Token key={`${tokenIndex}-${token.text}`} token={token} reveal={revealAll} />
                      ))}
                      <SentenceAudioButton sentence={sentence} controller={audio} />
                      {' '}
                    </span>
                  ))
                : turn.tokens.map((token, tokenIndex) => (
                    <Token key={`${tokenIndex}-${token.text}`} token={token} reveal={revealAll} />
                  ))}
            </p>
            {showPinyin && turn.pinyin && (
              <p className="text-sm leading-relaxed text-muted-foreground">{turn.pinyin}</p>
            )}
            {showEnglish && !prose && turn.en && (
              <p className="text-sm leading-relaxed text-muted-foreground">{turn.en}</p>
            )}
          </div>
        ))}
        {showEnglish && prose && view.text.translation && (
          <p className="border-t border-border pt-4 text-sm leading-relaxed text-muted-foreground">
            {view.text.translation}
          </p>
        )}
      </div>

      {view.names.length > 0 && (
        <section aria-labelledby="names-heading" className="border-t border-border p-5">
          <h2 id="names-heading" className="text-sm font-semibold">
            Names in this text
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Not vocabulary. Proper nouns are left out of the HSK lists and out of the coverage
            figure, so do not add them to your reviews.
          </p>
          <ul className="mt-3 flex flex-wrap gap-3">
            {view.names.map((noun) => (
              <li key={noun.hanzi} className="flex items-baseline gap-2 text-sm">
                <span lang="zh-CN" className="font-medium">
                  {noun.hanzi}
                </span>
                <span className="text-xs text-muted-foreground">{noun.pinyin}</span>
                <span className="text-xs text-muted-foreground">{noun.en}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {unknown.length > 0 && (
        <section aria-labelledby="glossary-heading" className="border-t border-border p-5">
          <h2 id="glossary-heading" className="text-sm font-semibold">
            {unknown.length} word{unknown.length === 1 ? '' : 's'} you would not know yet
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            From HSK {band + 1} and above, in the order they appear.
          </p>
          <div className="mt-3">
            <AddToDeck entries={unknown} />
            <FeedbackFlag
              className="mt-2"
              surface="reading"
              surfaceDetail={`HSK ${band} · glossary`}
              readingItemId={view.text.id}
              prompt={unknown
                .slice(0, 8)
                .map((entry) => `${entry.text} ${entry.pinyin}`.trim())
                .join("; ")}
              answer=""
              expected={unknown
                .slice(0, 8)
                .map((entry) => entry.gloss)
                .filter(Boolean)
                .join("; ")}
              label="Flag a gloss"
            />
          </div>
          <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
            {unknown.map((entry) => (
              <li key={entry.text} className="flex items-baseline gap-2 text-sm">
                <span lang="zh-CN" className="font-medium">
                  {entry.text}
                </span>
                {entry.pinyin && (
                  <span className="text-xs text-muted-foreground">{entry.pinyin}</span>
                )}
                {entry.gloss && (
                  <span className="truncate text-xs text-muted-foreground">{entry.gloss}</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Finish this reading" className="border-t border-border p-5">
        <FinishReading
          itemId={view.text.id}
          title={view.text.title}
          band={band}
          coverage={view.coverage.ratio}
          characters={characters}
        />
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border p-5">
        <Link
          href={`/read?band=${band}`}
          className="rounded-chip border border-border px-3 py-1.5 text-sm hover:bg-muted"
        >
          Back to the queue
        </Link>
        {unknown.length > 0 ? (
          <Link
            href={`/characters?q=${encodeURIComponent(unknown[0]!.text)}`}
            className="rounded-chip border border-border px-3 py-1.5 text-sm hover:bg-muted"
          >
            Look up {unknown[0]!.text}
          </Link>
        ) : (
          <span className="text-xs text-muted-foreground">
            No unknown words at this level. Read it for speed.
          </span>
        )}
      </footer>
    </article>
  );
}