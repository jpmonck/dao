"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import {
  STUDY_SHAPES,
  type ShapeId,
  composeShapedDay,
  yearsToProficiency,
} from "@/lib/planner/shapes";
import { dueLocalReviewCards, readLocalReviewCards } from "@/lib/review/local";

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

/**
 * Pick a study shape and see the actual day it composes, with real due cards
 * from local storage. The point is to show the shape of the day, not to start a
 * timer: a learner who sees "eight hours means four sittings and eleven breaks"
 * makes a better decision than one who sees "eight hours".
 */
export function ShapeDay({
  nextUnit,
}: {
  nextUnit: { id: string; title: string } | null;
}) {
  const [shapeId, setShapeId] = useState<ShapeId>("steady");
  const [dueCount, setDueCount] = useState(0);

  useEffect(() => {
    setDueCount(dueLocalReviewCards(readLocalReviewCards()).length);
  }, []);

  const shape = STUDY_SHAPES.find((entry) => entry.id === shapeId) ?? STUDY_SHAPES[1];

  const day = useMemo(
    () =>
      composeShapedDay(shape, {
        dueCount,
        hasLesson: true,
        nextUnit,
      }),
    [shape, dueCount, nextUnit],
  );

  return (
    <div>
      <fieldset className="flex flex-wrap items-center gap-2">
        <legend className="sr-only">Study shape</legend>
        <span className="text-sm font-medium">Shape</span>
        {STUDY_SHAPES.map((option) => {
          const active = option.id === shape.id;
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={active}
              onClick={() => setShapeId(option.id)}
              className={
                active
                  ? "rounded-full border border-primary bg-primary px-3 py-1 text-sm font-medium text-primary-foreground"
                  : "rounded-full border border-border px-3 py-1 text-sm font-medium hover:bg-secondary"
              }
            >
              {option.name}
            </button>
          );
        })}
      </fieldset>

      <p className="mt-2 text-sm text-muted-foreground">
        {shape.tagline} · {day.studyMinutes} minutes of study, {day.elapsedMinutes}{" "}
        minutes including breaks ·{" "}
        {yearsToProficiency(shape) < 10
          ? `~${yearsToProficiency(shape).toFixed(1)} years to C1-ish`
          : `~${Math.round(yearsToProficiency(shape))} years to C1-ish`}
      </p>

      <ol className="mt-4 space-y-1.5">
        {day.blocks.map((block) => (
          <li
            key={block.id}
            className={`flex flex-wrap items-baseline gap-x-2 gap-y-1 rounded-md border px-3 py-2 ${KIND_STYLES[block.kind]}`}
          >
            <span className="text-[10px] font-semibold uppercase tracking-wide">
              {KIND_LABEL[block.kind]}
            </span>
            <span className="text-sm font-medium text-foreground">
              {block.href ? (
                <Link href={block.href} className="underline-offset-4 hover:underline">
                  {block.title}
                </Link>
              ) : (
                block.title
              )}
            </span>
            <span className="ml-auto text-xs font-semibold tabular-nums">
              {block.minutes}′
            </span>
            <p className="w-full text-xs leading-relaxed text-muted-foreground">
              {block.reason}
            </p>
          </li>
        ))}
      </ol>

      {day.caution ? (
        <p className="mt-3 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm leading-relaxed text-amber-800 dark:text-amber-300">
          {day.caution}
        </p>
      ) : null}

      <p className="mt-3 text-sm">
        <Link
          href="/shapes"
          className="font-medium text-primary underline underline-offset-4"
        >
          Compare all five shapes and what breaks first →
        </Link>
      </p>
    </div>
  );
}
