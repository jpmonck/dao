"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { readCompletedUnits } from "@/lib/hsk/local-progress";
import { readStoredPlacement } from "@/lib/placement/local";
import {
  STUDY_SHAPES,
  type ShapeId,
  composeShapedDay,
  yearsToProficiency,
} from "@/lib/planner/shapes";
import { dueLocalReviewCards, readLocalReviewCards } from "@/lib/review/local";

const KIND_STYLES: Record<string, string> = {
  review: "border-brand/40 bg-brand/10 text-brand",
  lesson: "border-success/40 bg-success/10 text-success",
  input: "border-warning/40 bg-warning/10 text-warning",
  output: "border-brand bg-brand text-brand-contrast",
  break: "border-border bg-muted text-muted-foreground",
};

/** Reason text inside a block, where the block's own text colour is a fill. */
const KIND_REASON: Record<string, string> = {
  output: "text-brand-contrast",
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
  nextUnit: serverNextUnit,
  unitsByBand,
  defaultBand = 1,
}: {
  nextUnit: { id: string; title: string } | null;
  /** Full unit order per band, so completed units can be skipped like TodayPlan does. */
  unitsByBand?: Record<number, Array<{ id: string; title: string }>>;
  /** Band the plan uses when there is no placement result. */
  defaultBand?: number;
}) {
  const [shapeId, setShapeId] = useState<ShapeId>("steady");
  const [dueCount, setDueCount] = useState(0);
  const [nextUnit, setNextUnit] = useState<{ id: string; title: string } | null>(serverNextUnit);

  useEffect(() => {
    setDueCount(dueLocalReviewCards(readLocalReviewCards()).length);
    if (!unitsByBand) return;
    const band = readStoredPlacement()?.band ?? defaultBand;
    const completed = new Set(readCompletedUnits());
    const bands = Object.keys(unitsByBand)
      .map(Number)
      .sort((left, right) => left - right);
    // The learner's own band first, then onward: a finished band moves to the
    // next one instead of sending them back to unit 1.
    const order = [band, ...bands.filter((entry) => entry !== band)];
    let next: { id: string; title: string } | null = null;
    for (const entry of order) {
      const unit = (unitsByBand[entry] ?? []).find((candidate) => !completed.has(candidate.id));
      if (unit) {
        next = { id: unit.id, title: unit.title };
        break;
      }
    }
    setNextUnit(next);
  }, [defaultBand, unitsByBand]);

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
            className={`flex flex-wrap items-baseline gap-x-2 gap-y-1 rounded-chip border px-3 py-2 ${KIND_STYLES[block.kind]}`}
          >
            <span className="text-[10px] font-semibold uppercase tracking-wide">
              {KIND_LABEL[block.kind]}
            </span>
            <span
              className={`text-sm font-medium ${block.kind === "output" ? "text-brand-contrast" : "text-foreground"}`}
            >
              {block.href ? (
                <Link href={block.href} className="underline underline-offset-4">
                  {block.title}
                </Link>
              ) : (
                block.title
              )}
            </span>
            <span className="ml-auto text-xs font-semibold tabular-nums">
              {block.minutes}′
            </span>
            <p
              className={`w-full text-xs leading-relaxed ${KIND_REASON[block.kind] ?? "text-text-muted"}`}
            >
              {block.reason}
            </p>
          </li>
        ))}
      </ol>

      {day.caution ? (
        <p className="mt-3 rounded-chip border border-warning/40 bg-warning/10 px-3 py-2 text-sm leading-relaxed text-warning">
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
