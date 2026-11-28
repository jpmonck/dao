"use client";

import { PassageQuestionsDrill } from "@/components/drills/PassageQuestionsDrill";
import type { EssayItem } from "@/lib/reading/essays";
import { ESSAY_FAIL, ESSAY_PASS, ESSAY_POINT } from "@/lib/reading/essays-shared";

/**
 * Read an essay that quotes classical patterns, then say what each one does.
 *
 * The shell is shared with the news report; what is specific here is that every
 * question is about a phrase inside the essay and every wrong option is a modern
 * misreading, which is the failure this milestone names.
 */
export interface EssayDrillProps {
  item: EssayItem;
}

export function EssayDrill({ item }: EssayDrillProps) {
  return (
    <PassageQuestionsDrill
      item={item}
      point={ESSAY_POINT}
      band={4}
      passAt={ESSAY_PASS}
      failAt={ESSAY_FAIL}
      meta={`${item.characters} characters · ${item.questions.length} constructions`}
      copy={{
        start: "I have read it — annotate the constructions",
        answers: "The essay and the answers",
        translation: "Translation",
        hint: "Read it as often as you like; once you start, the essay comes off the screen. Each question quotes a phrase from it.",
        pass: "grammar.formal asks you to annotate ten classical constructions in a modern essay and paraphrase each. Nine of ten, with the paraphrase chosen from four, is that — and each wrong option was the modern reading of the character, which is the misreading this milestone is about. Writing classical prose yourself was not tested.",
        fail: "Six or fewer of ten means the classical patterns were read as their modern homographs: 未尝 as 'never', 但 as 'but', 至于 as 'up to'. That is a real falsification of the milestone's claim, whatever the vocabulary. The essay and the answers are below, so it is now study material.",
        between:
          "Seven or eight is above the fail floor and below the bar, so nothing is recorded. Register is a slow thing and a near miss is not evidence of absence.",
      }}
    />
  );
}
