import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { SpeakButton } from "@/components/vocabulary/SpeakButton";
import { audioUrlForKey } from "@/lib/audio/manifest";
import { BAND_LABELS, type HskBand } from "@/content/schema";
import { getGrammar, getGrammarPoints, getUnitsForGrammar } from "@/lib/content/load";
import { grammarTitle } from "@/lib/grammar/display";
import { displaySerif } from "@/lib/fonts/display";

interface PageProps {
  params: Promise<{ pointId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { pointId } = await params;
  const point = getGrammar(pointId);
  if (!point) return { title: "Grammar point not found" };
  const label = grammarTitle(point.title);
  const title = point.titleEnglish ? `${label} (${point.titleEnglish})` : label;
  return {
    title: `${title} — HSK ${point.band} grammar`,
    description: [point.pattern, point.explanation].filter(Boolean).join(" · ").slice(0, 180),
    alternates: { canonical: `/grammar/${point.id}` },
  };
}

export default async function GrammarPointPage({ params }: PageProps) {
  const { pointId } = await params;
  const point = getGrammar(pointId);
  if (!point) notFound();

  const band = point.band as HskBand;
  const points = getGrammarPoints(band);
  const index = points.findIndex((entry) => entry.id === point.id);
  const previous = index > 0 ? points[index - 1] : null;
  const next = index >= 0 && index < points.length - 1 ? points[index + 1] : null;
  const units = getUnitsForGrammar(point.id);
  const officialCount = point.examples.filter((example) => example.source !== "authored").length;

  return (
    <div className={`min-h-surface bg-background text-foreground ${displaySerif.variable}`}>
      <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            <li>
              <Link
                href="/grammar"
                className="rounded-chip underline-offset-4 hover:underline hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Grammar
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li>
              <Link
                href={`/grammar?band=${band}`}
                className="rounded-chip underline-offset-4 hover:underline hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                {BAND_LABELS[band]}
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li lang="zh-CN" aria-current="page" className="font-medium text-foreground">
              {grammarTitle(point.title)}
            </li>
          </ol>
        </nav>

        <header className="mt-6 space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold uppercase tracking-wide text-primary">
              {BAND_LABELS[band]} grammar
            </span>
            <span className="rounded-full border border-border px-2 py-0.5 text-muted-foreground">
              {point.categoryEnglish}
            </span>
            {point.subcategory ? (
              <span lang="zh-CN" className="rounded-full border border-border px-2 py-0.5 text-muted-foreground">
                {point.subcategory}
              </span>
            ) : null}
          </div>
          <h1 className="font-display text-display">
            {point.titleEnglish ?? grammarTitle(point.title)}
          </h1>
          {point.titleEnglish ? (
            <p lang="zh-CN" className="text-lg text-muted-foreground">
              {grammarTitle(point.title)}
            </p>
          ) : null}
        </header>

        {point.pattern ? (
          <section aria-labelledby="pattern-heading" className="mt-6 rounded-panel border border-border bg-card p-5">
            <h2 id="pattern-heading" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Pattern
            </h2>
            <p lang="zh-CN" className="mt-2 text-lg">
              {point.pattern}
            </p>
          </section>
        ) : null}

        {point.explanation ? (
          <section aria-labelledby="explanation-heading" className="mt-4 rounded-panel border border-border p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="explanation-heading" className="text-base font-semibold">
                What it does
              </h2>
              <span className="text-xs text-muted-foreground">
                {point.explanationSource === "official-en"
                  ? "Official English"
                  : point.explanationSource === "authored"
                    ? "Written for this course"
                    : "Course note; the pattern and examples are official"}
              </span>
            </div>
            <p className="mt-2 text-base leading-relaxed text-foreground/85">
              {point.explanation}
            </p>
          </section>
        ) : null}

        {point.trap ? (
          <section
            aria-labelledby="trap-heading"
            className="mt-4 rounded-panel border border-warning/40 bg-warning/5 p-5"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="trap-heading" className="text-base font-semibold">
                The usual mistake
              </h2>
              {point.explanationSource === "authored" ? null : (
                <span className="text-xs text-muted-foreground">Written for this course</span>
              )}
            </div>
            <p className="mt-2 text-base leading-relaxed text-foreground/85">{point.trap}</p>
          </section>
        ) : null}

        <section aria-labelledby="examples-heading" className="mt-8">
          <h2 id="examples-heading" className="text-h2 font-semibold">
            Examples
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {officialCount === point.examples.length
              ? `${officialCount} ${officialCount === 1 ? "sentence" : "sentences"} from the official list. Every one is safe to memorise as printed.`
              : `${officialCount} official ${officialCount === 1 ? "sentence" : "sentences"}, plus ${
                  point.examples.length - officialCount
                } written for this course so you can read the pattern with words you have already met.`}
          </p>
          <ol className="mt-3 space-y-3">
            {point.examples.map((example, i) => (
              <li key={`${point.id}-${i}`} className="rounded-panel border border-border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <p lang="zh-CN" className="text-lg leading-relaxed">
                    {example.zh}
                  </p>
                  <SpeakButton
                    text={example.zh}
                    src={audioUrlForKey(`s:${example.zh}`)}
                    label="Hear example"
                  />
                </div>
                {example.en ? (
                  <p className="mt-1 text-sm text-muted-foreground">{example.en}</p>
                ) : (
                  <p className="mt-1 text-xs text-muted-foreground">
                    No official English gloss for this sentence.
                  </p>
                )}
                {example.source === "authored" ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Written for this course, using only words the teaching unit has already taught.
                  </p>
                ) : null}
              </li>
            ))}
          </ol>
        </section>

        {units.length > 0 ? (
          <section aria-labelledby="units-heading" className="mt-8 rounded-panel border border-border p-5">
            <h2 id="units-heading" className="text-base font-semibold">
              Taught in
            </h2>
            <ul className="mt-2 space-y-1">
              {units.map((unit) => (
                <li key={unit.id}>
                  <Link
                    href={`/hsk/unit/${unit.id}`}
                    className="text-sm font-medium text-primary underline underline-offset-4"
                  >
                    Unit {unit.index}: <span lang="zh-CN">{unit.title}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section aria-labelledby="practice-heading" className="mt-8 rounded-panel border border-primary/40 bg-primary/5 p-5">
          <h2 id="practice-heading" className="text-base font-semibold">
            Practice this pattern
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            The grammar drill builds word-order, fill-in-the-blank and translation questions from the
            official examples, inside HSK {band} vocabulary.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              href={`/drills/grammar?band=${band}`}
              className="rounded-chip bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
            >
              Open the grammar drill
            </Link>
            <Link
              href={`/hsk/${band === 7 ? "7-9" : band}`}
              className="rounded-chip border border-border px-3 py-1.5 text-sm font-medium"
            >
              All {BAND_LABELS[band]} units
            </Link>
          </div>
        </section>

        <nav aria-label="Grammar points in this band" className="mt-8 flex items-center justify-between gap-3 border-t border-border pt-5">
          {previous ? (
            <Link
              href={`/grammar/${previous.id}`}
              className="max-w-[45%] text-sm font-medium text-primary underline underline-offset-4"
            >
              ← <span lang="zh-CN">{grammarTitle(previous.title)}</span>
            </Link>
          ) : (
            <span />
          )}
          {next ? (
            <Link
              href={`/grammar/${next.id}`}
              className="max-w-[45%] text-right text-sm font-medium text-primary underline underline-offset-4"
            >
              <span lang="zh-CN">{grammarTitle(next.title)}</span> →
            </Link>
          ) : (
            <span />
          )}
        </nav>
      </div>
    </div>
  );
}
