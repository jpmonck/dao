import type { Metadata } from "next";
import Link from "next/link";

import { IdiomDrill } from "@/components/drills/IdiomDrill";
import { idiomBank, idiomQuestions, idiomsMissing } from "@/lib/culture/idioms";
import { IDIOM_FAIL, IDIOM_ITEMS, IDIOM_POINT } from "@/lib/culture/idioms-shared";
import { MainNav } from "@/components/layout/main-nav";
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: "Chengyu bank · Dao",
  description:
    "Fifty four-character idioms, each in a sentence it has to fit. Milestone culture.chengyu-50, evidence that can only fail.",
};

export default function IdiomsPage() {
  const questions = idiomQuestions();
  const bank = idiomBank();
  const missing = idiomsMissing();

  return (
    <main className={`min-h-screen bg-background text-foreground ${displaySerif.variable}`}>
      <MainNav />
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
            Milestone culture.chengyu-50 · point {IDIOM_POINT}
          </p>
          <h1 className="font-display text-display">
            {bank.length} idioms, each in a sentence
          </h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            The milestone asks for fifty idioms used correctly with the story behind each one. This
            page can only test the first half of that, badly: recognising which idiom belongs in a
            sentence.
          </p>
        </header>

        <section aria-labelledby="bar-heading" className="mt-6 rounded-panel border border-border bg-card p-4">
          <h2 id="bar-heading" className="text-base font-semibold">
            Why this evidence can only be a failure
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            <span className="font-medium text-foreground">culture.chengyu-50</span> is about production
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
            The bank is incomplete: {missing.join(", ")}.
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
            One row per item with{" "}
            <code className="break-words">
              kind: &quot;reading&quot;, point: &quot;{IDIOM_POINT}&quot;, exerciseId: &quot;cy-07#1&quot;
            </code>{" "}
            — fifty rows or nothing. Nothing is sent to a server, and the record stops being evidence
            the moment the bank changes underneath it.
          </p>
        </section>
      </div>
    </main>
  );
}
