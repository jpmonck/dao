"use client";

import type { BeiItem } from "@/lib/drills/bei";
import { BEI_POINT } from "@/lib/drills/bei-grade";

import { TransformationDrill, type TransformationItemView } from "./TransformationDrill";

export interface BeiDrillProps {
  items: BeiItem[];
}

function constructionLabel(construction: "ba" | "bei"): string {
  return construction === "ba" ? "把 construction" : "被 construction";
}

function provenanceOf(item: BeiItem): string {
  return item.source === "corpus" && item.sourcePointId
    ? `Official HSK example (${item.sourcePointId}${
        item.sourceExampleIndex === null ? "" : `, sentence ${item.sourceExampleIndex + 1}`
      }).`
    : "Authored item for this drill, not an official sentence.";
}

/**
 * 把/被 transformation drill.
 *
 * The shell is shared with the complement drill; this adapter supplies the
 * framing, the per-item labels and the provenance line. Keeping the 把/被 bank
 * out of the client bundle is still the shell's job: these items arrive seeded
 * from the server page.
 */
export function BeiDrill({ items }: BeiDrillProps) {
  const views: TransformationItemView[] = items.map((item) => ({
    id: item.id,
    band: item.band,
    base: item.base,
    gloss: item.gloss,
    answer: item.answer,
    answerIndex: item.answerIndex,
    options: item.options,
    tag: constructionLabel(item.construction),
    eyebrow: `Transform into ${item.construction === "ba" ? "把" : "被"}`,
    provenance: provenanceOf(item),
  }));

  return (
    <TransformationDrill
      variant="bei"
      items={views}
      point={BEI_POINT}
      instruction="Choose the one grammatical 把 or 被 rendering. Three of the four are the failure modes this construction invites."
      ariaLabel="把 and 被 transformation drill"
      doneNoun="transformed"
    />
  );
}
