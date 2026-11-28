"use client";

import type { ComplementItem } from "@/lib/drills/complements";
import {
  COMPLEMENTS_POINT,
  COMPLEMENT_KIND_LABELS,
} from "@/lib/drills/complements-grade";

import { TransformationDrill, type TransformationItemView } from "./TransformationDrill";

export interface ComplementDrillProps {
  items: ComplementItem[];
}

/**
 * Complement drill: rewrite each sentence with the right 结果/趋向/可能补语.
 *
 * The bank is authored rather than official — the syllabus ships no complement
 * transformation set — and every item says so. The English gloss is part of the
 * item, not decoration: 看完 and 看好 are both grammatical, so without a gloss
 * pinning the intended outcome the drill would be asking for a preference
 * instead of a complement.
 */
export function ComplementDrill({ items }: ComplementDrillProps) {
  const views: TransformationItemView[] = items.map((item) => ({
    id: item.id,
    band: item.band,
    base: item.base,
    gloss: item.gloss,
    answer: item.answer,
    answerIndex: item.answerIndex,
    options: item.options,
    tag: COMPLEMENT_KIND_LABELS[item.kind],
    eyebrow: COMPLEMENT_KIND_LABELS[item.kind],
    provenance: `Authored item for this drill, testing ${item.complement}. Not an official HSK sentence.`,
  }));

  return (
    <TransformationDrill
      variant="complements"
      items={views}
      point={COMPLEMENTS_POINT}
      instruction="Choose the rewrite that carries the meaning in the gloss. Three of the four put the complement, the potential marker or the direction in the wrong place."
      ariaLabel="Complement of result, direction and possibility drill"
      doneNoun="rewritten"
    />
  );
}
