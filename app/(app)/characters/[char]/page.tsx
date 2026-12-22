import Link from "next/link";

import { notFound } from "next/navigation";

import { SpeakButton } from "@/components/vocabulary/SpeakButton";
import { audioUrlForKey } from "@/lib/audio/manifest";
import {
  getCharacterGraph,
  getCharacterRow,
  getPhoneticFamily,
  getWordsForCharacter,
  type CharacterCue,
} from "@/lib/content/load";

/** Counts are English copy: pin the locale rather than inherit the runtime's. */
const numberFormat = new Intl.NumberFormat("en-US");

const CUE_COPY: Record<
  CharacterCue,
  { label: string; verdict: string; tone: "good" | "warn" | "bad" }
> = {
  exact: {
    label: "Sound and tone match",
    verdict:
      "The sound part gives you the whole syllable, tone included. This is the best case and still worth checking against a near-twin.",
    tone: "good",
  },
  syllable: {
    label: "Sound matches, tone does not",
    verdict:
      "The sound part gives you a pronounceable syllable, but the tone is wrong. Learn the syllable from the shape and the tone as a separate fact — this is the most common way a sound clue misleads you.",
    tone: "warn",
  },
  initial: {
    label: "Only the first sound matches",
    verdict:
      "Weak clue. You get the opening consonant and nothing else, which is barely better than a guess.",
    tone: "warn",
  },
  final: {
    label: "Only the rhyme matches",
    verdict:
      "Weak clue. The vowel ending survives but the opening sound does not, so treat this as a memory hook rather than a reading.",
    tone: "warn",
  },
  none: {
    label: "No usable sound clue",
    verdict:
      "Nothing in this character predicts its sound. Roughly 40% of characters are like this, including most of the oldest and most frequent ones. It has to be learned by heart.",
    tone: "bad",
  },
};

const ROLE_COPY: Record<string, string> = {
  semantic: "meaning",
  phonetic: "sound",
  both: "meaning and sound",
  other: "structural or secondary part",
};

const BAND_LABELS: Record<number, string> = {
  1: "HSK 1",
  2: "HSK 2",
  3: "HSK 3",
  4: "HSK 4",
  5: "HSK 5",
  6: "HSK 6",
  7: "HSK 7-9",
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ char: string }>;
}) {
  const { char } = await params;
  const decoded = decodeURIComponent(char);
  const row = getCharacterRow(decoded);
  if (!row) return { title: "Character" };
  return {
    title: `${decoded} ${row.pinyin ?? ""} — ${row.gloss.split(";")[0] || "character"}`,
    description: `Radical, components, stroke count and phonetic reliability for ${decoded}.`,
  };
}

export default async function CharacterPage({
  params,
}: {
  params: Promise<{ char: string }>;
}) {
  const { char } = await params;
  const hanzi = decodeURIComponent(char);
  if ([...hanzi].length !== 1) notFound();

  const row = getCharacterRow(hanzi);
  const graph = getCharacterGraph(hanzi);
  if (!row) notFound();

  const words = getWordsForCharacter(hanzi);
  const family = row.phonetic ? getPhoneticFamily(row.phonetic) : [];
  const cue = row.cue ? CUE_COPY[row.cue] : null;

  const toneClass =
    cue?.tone === "good"
      ? "border-success/40 bg-success/10 text-success"
      : cue?.tone === "warn"
        ? "border-warning/40 bg-warning/10 text-warning"
        : "border-border bg-card text-foreground";

  return (
    <div className="min-h-surface bg-background text-foreground">
      <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            <li>
              <Link
                href="/hsk"
                className="rounded-chip underline-offset-4 hover:text-foreground hover:underline"
              >
                Lessons
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li>
              <Link
                href="/characters"
                className="rounded-chip underline-offset-4 hover:text-foreground hover:underline"
              >
                Characters
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="font-medium text-foreground">
              {hanzi}
            </li>
          </ol>
        </nav>

        <header className="mt-6 flex flex-wrap items-end gap-5">
          <h1
            lang="zh-CN"
            className="text-7xl font-semibold leading-none sm:text-8xl"
          >
            {hanzi}
          </h1>
          <div className="min-w-0 space-y-1">
            <p className="text-xl font-medium">
              {row.pinyin ?? "no reading recorded"}
            </p>
            <p className="text-sm text-muted-foreground">
              {row.strokes ? `${row.strokes} strokes` : "stroke count unknown"}
              {row.radical ? ` · radical ${row.radical}` : ""}
              {row.band ? ` · ${BAND_LABELS[row.band]}` : " · not in HSK"}
              {row.frequencyRank
                ? ` · frequency rank ${numberFormat.format(row.frequencyRank)}`
                : ""}
            </p>
            <SpeakButton
              text={hanzi}
              src={audioUrlForKey(
                `c${Array.from(hanzi)[0]?.codePointAt(0)?.toString(16) ?? ""}`,
              )}
            />
          </div>
        </header>

        {row.gloss ? (
          <p className="mt-5 text-base leading-relaxed">
            {row.gloss
              .split(";")
              .map((part) => part.trim())
              .filter(Boolean)
              .join(" · ")}
          </p>
        ) : (
          <p className="mt-5 text-sm text-muted-foreground">
            No English gloss recorded for this character.
          </p>
        )}

        <section aria-labelledby="structure-heading" className="mt-10">
          <h2 id="structure-heading" className="text-lg font-semibold">
            How it is built
          </h2>
          {graph && graph.components.length > 0 ? (
            <>
              <p className="mt-1 text-sm text-muted-foreground">
                Decomposition:{" "}
                <span lang="zh-CN" className="text-base text-foreground">
                  {graph.ids || "—"}
                </span>
              </p>
              <ul className="mt-4 grid gap-2 sm:grid-cols-2">
                {graph.components.map((component) => (
                  <li
                    key={component.char}
                    className="rounded-chip border border-border bg-card p-4"
                  >
                    <div className="flex items-baseline gap-3">
                      <Link
                        href={`/characters/${encodeURIComponent(component.char)}`}
                        lang="zh-CN"
                        className="text-3xl font-semibold underline-offset-4 hover:text-primary hover:underline"
                      >
                        {component.char}
                      </Link>
                      <span className="text-sm text-muted-foreground">
                        {component.pinyin ?? "—"}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                      {component.gloss ?? "no gloss recorded"}
                    </p>
                    <p className="mt-2 text-[11px] uppercase tracking-wide text-muted-foreground">
                      {ROLE_COPY[component.role] ?? component.role}
                    </p>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              No decomposition is recorded for this character. Some of the oldest
              characters are single indivisible units, which is why they have to
              be learned whole.
            </p>
          )}
        </section>

        <section
          aria-labelledby="sound-heading"
          className="mt-10 rounded-chip border border-border bg-card p-5"
        >
          <h2 id="sound-heading" className="text-lg font-semibold">
            Can you guess the sound?
          </h2>
          {row.phonetic && cue ? (
            <>
              <p className={`mt-3 rounded-chip border p-3 text-sm ${toneClass}`}>
                <span className="font-semibold">{cue.label}.</span> {cue.verdict}
              </p>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                The sound part here is{" "}
                <Link
                  href={`/characters/${encodeURIComponent(row.phonetic)}`}
                  lang="zh-CN"
                  className="text-base font-medium text-foreground underline underline-offset-4"
                >
                  {row.phonetic}
                </Link>
                .{" "}
                {row.cue === "exact"
                  ? `Read ${row.phonetic} and you get the whole reading of ${hanzi}, tone included. Verify the tone against a recording before memorising it, because an exact match is a coincidence of history rather than a rule.`
                  : row.cue === "syllable"
                    ? `Read ${row.phonetic} and you get the syllable of ${hanzi}, but not its tone. Learn the shape for the sound and the tone as a separate fact.`
                    : `Read ${row.phonetic} and you get a partial lead on ${hanzi} — useful as a memory hook, not enough to read the character cold.`}
              </p>
            </>
          ) : (
            <p className="mt-3 rounded-chip border border-border p-3 text-sm leading-relaxed">
              <span className="font-semibold">No usable sound clue.</span>{" "}
              {cue?.verdict ??
                "Nothing in this character predicts how it sounds, so it has to be memorised as a whole."}
            </p>
          )}
        </section>

        {family.length > 1 ? (
          <section aria-labelledby="family-heading" className="mt-10">
            <h2 id="family-heading" className="text-lg font-semibold">
              The family
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              These characters share the sound part{" "}
              <span lang="zh-CN" className="text-base text-foreground">
                {row.phonetic}
              </span>
              . Learning the component once gets you several characters, which is
              why this is worth more than memorising each one separately.
            </p>
            <ul className="mt-4 flex flex-wrap gap-2">
              {family.map((member) => (
                <li key={member.hanzi}>
                  <Link
                    href={`/characters/${encodeURIComponent(member.hanzi)}`}
                    className={
                      member.hanzi === hanzi
                        ? "flex flex-col items-center rounded-chip border border-primary bg-primary/10 px-3 py-2"
                        : "flex flex-col items-center rounded-chip border border-border px-3 py-2 hover:border-primary/60 hover:bg-secondary"
                    }
                  >
                    <span lang="zh-CN" className="text-2xl font-semibold leading-none">
                      {member.hanzi}
                    </span>
                    <span className="mt-1 text-[11px] text-muted-foreground">
                      {member.pinyin ?? "—"}
                    </span>
                    <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      {member.cue ?? "none"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {words.length > 0 ? (
          <section aria-labelledby="words-heading" className="mt-10 border-t border-border pt-8">
            <h2 id="words-heading" className="text-lg font-semibold">
              Words that use it
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              From the HSK vocabulary, most frequent first. A character is learned
              through the words it lives in, not on its own.
            </p>
            <ul className="mt-4 grid gap-2 sm:grid-cols-2">
              {words.map((word) => (
                <li key={word.id}>
                  <Link
                    href={`/vocabulary/${word.id}`}
                    className="flex items-baseline justify-between gap-3 rounded-chip border border-border bg-card px-3 py-2 hover:border-primary/60 hover:bg-secondary"
                  >
                    <span lang="zh-CN" className="text-lg font-medium">
                      {word.hanzi}
                    </span>
                    <span className="min-w-0 truncate text-xs text-muted-foreground">
                      {word.pinyin} · {word.meanings[0] ?? ""}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <nav aria-label="Related" className="mt-10 flex flex-wrap gap-2 border-t border-border pt-6">
          <Link
            href="/characters"
            className="rounded-chip border border-border px-3 py-1.5 text-sm hover:bg-secondary"
          >
            All characters
          </Link>
          {row.radical ? (
            <Link
              href={`/characters?radical=${encodeURIComponent(row.radical)}`}
              className="rounded-chip border border-border px-3 py-1.5 text-sm hover:bg-secondary"
            >
              Radical {row.radical}
            </Link>
          ) : null}
          <Link
            href="/pronounce"
            className="rounded-chip border border-border px-3 py-1.5 text-sm hover:bg-secondary"
          >
            Practise the tone
          </Link>
        </nav>
      </div>
    </div>
  );
}
