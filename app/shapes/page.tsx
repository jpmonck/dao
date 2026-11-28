import type { Metadata } from "next";
import Link from "next/link";

import { MainNav } from "@/components/layout/main-nav";
import {
  LESSON_SPINE_HOURS,
  STUDY_SHAPES,
  type StudyShape,
  composeShapedDay,
  dailyAllocation,
  weeklyMinutes,
  weeksToFinishSpine,
  yearlyHours,
  yearsToProficiency,
} from "@/lib/planner/shapes";

export const metadata: Metadata = {
  title: "Study shapes | Dao",
  description:
    "Five honest schedules for learning Chinese, from ten minutes a day to eight hours, with the calendar cost of each stated plainly.",
};

const KIND_STYLES: Record<string, string> = {
  review: "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  lesson: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  input: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  output: "border-fuchsia-500/40 bg-fuchsia-500/10 text-fuchsia-700 dark:text-fuchsia-300",
  break: "border-border bg-muted text-muted-foreground",
};

const KIND_LABEL: Record<string, string> = {
  review: "Review",
  lesson: "Lesson",
  input: "Input",
  output: "Output",
  break: "Break",
};

function hoursPerWeek(shape: StudyShape): string {
  return (weeklyMinutes(shape) / 60).toFixed(1);
}

function ShapeCard({ shape }: { shape: StudyShape }) {
  const allocation = dailyAllocation(shape);
  const day = composeShapedDay(shape, { dueCount: 60 });
  const years = yearsToProficiency(shape);
  const weeks = weeksToFinishSpine(shape);

  return (
    <article className="flex h-full flex-col rounded-lg border border-border bg-card p-5">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold leading-tight">{shape.name}</h3>
          <p className="mt-0.5 text-sm text-muted-foreground">{shape.tagline}</p>
        </div>
        <span className="rounded-sm border border-border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
          {shape.sittings === 1 ? "1 sitting" : `${shape.sittings} sittings`}
        </span>
      </header>

      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{shape.forWhom}</p>

      <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ["Weekly", `${hoursPerWeek(shape)} h`],
          ["Yearly", `${Math.round(yearlyHours(shape))} h`],
          ["Proficiency", `${years < 10 ? years.toFixed(1) : Math.round(years)} yr`],
          ["Lesson spine", `${Math.round(weeks)} wk`],
        ].map(([label, value]) => (
          <div key={label} className="rounded-md border border-border/70 bg-background/40 px-2.5 py-2">
            <dt className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              {label}
            </dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          How the time splits
        </p>
        <div className="mt-1.5 flex h-2 overflow-hidden rounded-full border border-border">
          {allocation.review > 0 ? (
            <span
              className="bg-sky-500"
              style={{ width: `${(allocation.review / shape.minutesPerDay) * 100}%` }}
              title={`Review ${allocation.review} min`}
            />
          ) : null}
          {allocation.lesson > 0 ? (
            <span
              className="bg-emerald-500"
              style={{ width: `${(allocation.lesson / shape.minutesPerDay) * 100}%` }}
              title={`Lesson ${allocation.lesson} min`}
            />
          ) : null}
          {allocation.input > 0 ? (
            <span
              className="bg-amber-500"
              style={{ width: `${(allocation.input / shape.minutesPerDay) * 100}%` }}
              title={`Input ${allocation.input} min`}
            />
          ) : null}
          {allocation.output > 0 ? (
            <span
              className="bg-fuchsia-500"
              style={{ width: `${(allocation.output / shape.minutesPerDay) * 100}%` }}
              title={`Output ${allocation.output} min`}
            />
          ) : null}
        </div>
        <p className="mt-1.5 text-xs tabular-nums text-muted-foreground">
          review {allocation.review} · lesson {allocation.lesson} · input{" "}
          {allocation.input} · output {allocation.output} minutes
        </p>
      </div>

      <div className="mt-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          A day at this shape
        </p>
        <ol className="mt-1.5 flex flex-wrap gap-1">
          {day.blocks.map((block) => (
            <li
              key={block.id}
              className={`rounded-sm border px-1.5 py-0.5 text-[10px] font-medium ${KIND_STYLES[block.kind]}`}
              title={block.reason}
            >
              {KIND_LABEL[block.kind]} {block.minutes}′
            </li>
          ))}
        </ol>
        {day.caution ? (
          <p className="mt-2 text-xs leading-relaxed text-amber-700 dark:text-amber-300">
            {day.caution}
          </p>
        ) : null}
      </div>

      <div className="mt-4 border-t border-border pt-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          What breaks first
        </p>
        <ul className="mt-1.5 space-y-1.5">
          {shape.honesty.map((line) => (
            <li key={line} className="text-sm leading-relaxed text-muted-foreground">
              {line}
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}

export default function ShapesPage() {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <MainNav />
      <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            <li>
              <Link
                href="/plan"
                className="rounded-sm underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Today
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="font-medium text-foreground">
              Study shapes
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-2xl space-y-3">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Study shapes</h1>
          <p className="text-base leading-relaxed text-muted-foreground">
            &ldquo;How long until I&apos;m fluent?&rdquo; has no answer on its own,
            because it is not a property of Chinese. It is a property of how many
            hours a person actually sustains. So pick a shape — an honest
            configuration of daily minutes and weekly days — and the calendar
            follows from it.
          </p>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Eight-hour days are on this list. They work, they are the only shape
            that reaches real proficiency inside a year, and almost nobody
            sustains them. The point of listing them honestly is so that the
            choice is real rather than aspirational.
          </p>
        </header>

        <section aria-labelledby="premise-heading" className="mt-8 rounded-lg border border-border bg-card p-5">
          <h2 id="premise-heading" className="text-sm font-semibold">
            Two numbers that decide everything
          </h2>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <div>
              <p className="text-2xl font-semibold tabular-nums">
                {LESSON_SPINE_HOURS.toFixed(1)} h
              </p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                The entire deliberate lesson content of HSK 1–9, at the spine&apos;s
                own target minutes. It is a small, finite thing. Anyone can finish
                it in a week at eight hours a day — and still not read a
                newspaper, because decoding lessons is not where fluency comes
                from.
              </p>
            </div>
            <div>
              <p className="text-2xl font-semibold tabular-nums">2,200 h</p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                The widely cited FSI figure for professional working proficiency in
                a Category IV language — the category Mandarin is in. It is class
                hours for a diplomat, so treat it as a rough target for
                &ldquo;C1-ish&rdquo;, not a promise.
              </p>
            </div>
          </div>
          <p className="mt-3 border-t border-border pt-3 text-sm leading-relaxed text-muted-foreground">
            The gap between those two numbers is the whole story. Lessons stay a
            small slice of every shape, and the slices of review, input and output
            grow instead. That is also why volume does not scale linearly: past
            roughly three hours of deliberate work a day, extra time is only
            productive as input and speaking.
          </p>
        </section>

        <section aria-labelledby="shapes-heading" className="mt-10">
          <h2 id="shapes-heading" className="text-lg font-semibold">
            Pick the one you will actually do
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Ordered by daily volume. Every projection below assumes the schedule is
            kept, which is the part that usually fails — so the honest note under
            each shape says what breaks first.
          </p>

          <ul className="mt-4 grid gap-4 lg:grid-cols-2">
            {STUDY_SHAPES.map((shape) => (
              <li key={shape.id}>
                <ShapeCard shape={shape} />
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="moving-heading" className="mt-10 rounded-lg border border-border bg-card p-5">
          <h2 id="moving-heading" className="text-lg font-semibold">
            Changing shape
          </h2>
          <div className="mt-2 space-y-2 text-sm leading-relaxed text-muted-foreground">
            <p>
              Move up only after a shape has held for a month. The failure mode is
              not learning slowly; it is starting at eight hours, missing two days,
              and quitting. Steady for a year beats Sabbatical for three weeks,
              every time.
            </p>
            <p>
              Moving down is not failure either. Dropping to Spark during a busy
              month keeps the review queue from rotting, which is the only thing
              that genuinely costs you ground. You can return to a larger shape
              afterwards without starting over.
            </p>
            <p>
              Whatever the shape, the order inside a day does not change: clear
              what is due, then meet new material, then take in a lot of
              comprehensible language, then speak and get corrected.
            </p>
          </div>
          <p className="mt-4">
            <Link
              href="/plan"
              className="inline-flex items-center rounded-md border border-border px-3 py-1.5 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              See today&apos;s plan →
            </Link>
          </p>
        </section>
      </div>
    </main>
  );
}
