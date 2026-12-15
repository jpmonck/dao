import type { Metadata } from "next";
import Link from "next/link";

import { IdiomDrill } from "@/components/drills/IdiomDrill";
import { idiomBank, idiomQuestions, idiomsMissing } from "@/lib/culture/idioms";
import { IDIOM_FAIL, IDIOM_ITEMS } from "@/lib/culture/idioms-shared";
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: "Chengyu bank",
  description:
    "Fifty four-character idioms, each in a sentence it has to fit. Recognition practice that can rule things out but never pass you.",
};

export default function IdiomsPage() {
  const questions = idiomQuestions();
  const bank = idiomBank();
  const missing = idiomsMissing();

  return (
    <div className={`min-h-surface bg-background text-foreground ${displaySerif.variable}`}>
      <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            <li>
              <Link
                href="/drills"
                className="rounded-chip underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Drills
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="font-medium text-foreground">
              Chengyu bank
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-2xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Reading · idioms in context
          </p>
          <h1 className="font-display text-display">
            {bank.length} idioms, each in a sentence
          </h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            The milestone asks for fifty idioms used correctly with the story behind each one. This
            page tests recognition — which idiom belongs in a sentence — and after each answer shows
            the story behind the image. It still cannot see you reach for one in speech.
          </p>
        </header>

        <section aria-labelledby="bar-heading" className="mt-6 rounded-panel border border-border bg-card p-4">
          <h2 id="bar-heading" className="text-base font-semibold">
            Why this evidence can only be a failure
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            <span className="font-medium text-foreground">The milestone</span> is about production
            — reaching for 未雨绸缪 at the moment it applies, and being able to tell where it came
            from. A gap-fill cannot see either. So the rule is fail-only: at or below {IDIOM_FAIL} of{" "}
            {IDIOM_ITEMS} on a four-way choice, guessing would have produced the same score, and that
            is recorded as evidence the idioms are not recognised. Anything above the floor writes
            nothing, because recognising fifty idioms is not the milestone and must not be banked as
            if it were.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            The distractors are curated, not random: three idioms from the same meaning
            neighbourhood, so 有备无患 is offered against 未雨绸缪 and 亡羊补牢 rather than against
            乱七八糟. Every wrong option is an idiom a learner could genuinely reach for.
          </p>
        </section>

        {missing.length > 0 ? (
          <p className="mt-4 rounded-chip border border-destructive/40 bg-destructive/5 p-3 text-xs">
            {missing.length === 1 ? "One idiom is" : `${missing.length} idioms are`} not ready yet,
            so {missing.length === 1 ? "it is" : "they are"} left out. The bank only opens when all{" "}
            {IDIOM_ITEMS} are ready.
          </p>
        ) : null}

        <section aria-labelledby="drill-heading" className="mt-8">
          <h2 id="drill-heading" className="sr-only">
            Practice
          </h2>
          {questions.length > 0 ? (
            <IdiomDrill questions={questions} />
          ) : (
            <p className="rounded-panel border border-dashed border-border p-6 text-sm text-muted-foreground">
              No idioms are ready yet.
            </p>
          )}
        </section>

        <section aria-labelledby="evidence-heading" className="mt-8 border-t border-border pt-4">
          <h2 id="evidence-heading" className="text-sm font-semibold">
            What gets recorded
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Your answers are scored in this browser and nowhere else — all fifty are needed or
            nothing is recorded. Nothing is sent to a server, and the record stops being evidence
            the moment the bank changes underneath it.
          </p>
        </section>
      </div>
    </div>
  );
}
