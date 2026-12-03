import { AudioLines, BookOpen, Mic, RefreshCw, PenLine, BookOpenCheck, Dumbbell } from "lucide-react";

import { getUnitSummaries } from "@/lib/content/load";
import { composePlan, type PlanBlockKind } from "@/lib/planner/compose";

/**
 * Day one, composed rather than described.
 *
 * The landing page used to say what the product does. This shows it: the card
 * below is the output of the same planner `/today` runs, for a learner with no
 * history and twenty minutes, on the first unit of HSK 1. That makes the
 * preview impossible to drift — a new block order, a renamed stage or a
 * retitled unit appears here the next time the page is built.
 *
 * It is a server component and the page is static, so the plan is composed
 * once at build time. Nothing here reads a clock in the browser, and nothing
 * here is interactive: it is a picture of a page, and the figure is wrapped in
 * a link to the real one so the only affordance is the true destination.
 */

const KIND_LABEL: Record<PlanBlockKind, string> = {
  review: "Review",
  lesson: "Lesson",
  reading: "Reading",
  dictation: "Dictation",
  drill: "Drill",
  tutor: "Speaking",
  break: "Break",
};

const KIND_ICON: Record<PlanBlockKind, typeof AudioLines> = {
  review: RefreshCw,
  lesson: BookOpen,
  reading: BookOpenCheck,
  dictation: PenLine,
  drill: Dumbbell,
  tutor: Mic,
  break: AudioLines,
};

const HAN = /\p{Script=Han}/u;

/** Twenty minutes: long enough to show a full day, short enough to be a promise. */
const PREVIEW_MINUTES = 20;

export function DayOnePreview() {
  const [unit] = getUnitSummaries(1);
  if (!unit) return null;

  const plan = composePlan({
    now: new Date(),
    band: 1,
    nextUnit: {
      id: unit.id,
      title: unit.title,
      targetMinutes: unit.targetMinutes,
      band: 1,
    },
    dueCount: 0,
    completedUnitCount: 0,
    minutesAvailable: PREVIEW_MINUTES,
  });

  return (
    <figure className="mx-auto w-full max-w-md lg:max-w-none">
      {/*
        The sheets are scoped to the card, not the figure: sized to the whole
        figure they would run on behind the caption and read as a stray border.
      */}
      <div className="relative">
        {/* Two sheets behind, so the card reads as a course rather than one page. */}
        <div
          aria-hidden="true"
          className="absolute inset-x-5 top-3 h-full rounded-panel border border-border bg-surface"
        />
        <div
          aria-hidden="true"
          className="absolute inset-x-10 top-6 h-full rounded-panel border border-border bg-background"
        />

        <div className="relative overflow-hidden rounded-panel border border-border bg-card shadow-panel">
        <div className="flex items-center justify-between border-b border-border bg-surface px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-chip border border-border bg-background text-base font-bold leading-none text-seal">
              道
            </span>
            <span className="text-sm font-semibold">Day one</span>
          </div>
          <span className="text-caption tabular-nums text-text-muted">
            {plan.totalMinutes} minutes
          </span>
        </div>

        <ol>
          {plan.blocks.map((block) => {
            const Icon = KIND_ICON[block.kind];
            return (
              <li
                key={block.id}
                className="flex gap-3 border-b border-border px-5 py-3.5 last:border-b-0"
              >
                <Icon
                  className="mt-0.5 h-4 w-4 shrink-0 text-text-muted"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-2 text-micro uppercase text-text-muted">
                    <span>{KIND_LABEL[block.kind]}</span>
                    <span className="tabular-nums">{block.minutes} min</span>
                  </div>
                  <p
                    className="mt-0.5 text-body font-medium text-text"
                    lang={HAN.test(block.title) ? "zh-CN" : undefined}
                  >
                    {block.title}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>

        <div className="border-t border-border bg-surface px-5 py-3.5">
          <p className="text-micro uppercase text-text-muted">
            Words in this lesson
          </p>
          <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
            {unit.sampleWords.slice(0, 3).map((word) => (
              <li key={word.hanzi} className="text-small leading-tight">
                <span lang="zh-CN" className="font-medium text-text">
                  {word.hanzi}
                </span>{" "}
                <span className="text-text-muted">{word.pinyin}</span>
                <span className="block text-caption text-text-muted">
                  {(word.gloss.split(";")[0] ?? word.gloss).trim()}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      </div>

      <figcaption className="mx-auto mt-5 max-w-sm text-center text-caption leading-relaxed text-text-muted lg:text-left">
        Not an illustration of the idea: this is the session the app will
        actually compose for your first day, twenty minutes long, built from real
        course content.
      </figcaption>
    </figure>
  );
}
