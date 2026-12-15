"use client";

import { PassageQuestionsDrill } from "@/components/drills/PassageQuestionsDrill";
import type { ReportItem } from "@/lib/reading/reports";
import { REPORT_FAIL, REPORT_PASS, REPORT_POINT } from "@/lib/reading/reports-shared";

/**
 * Read a news report, then answer ten questions with the report off the screen.
 *
 * The shell is shared with the classical-register essay; what is specific to this
 * milestone is the thresholds and the copy — above all, that a pass is evidence
 * the report was understood, not that a summary was written.
 */
export interface ReportDrillProps {
  item: ReportItem;
}

export function ReportDrill({ item }: ReportDrillProps) {
  return (
    <PassageQuestionsDrill
      item={item}
      point={REPORT_POINT}
      band={4}
      passAt={REPORT_PASS}
      failAt={REPORT_FAIL}
      meta={`${item.characters} characters`}
      copy={{
        start: "I have read it — start the questions",
        answers: "The report and the answers",
        translation: "Translation",
        hint: "Read it as often as you like; once you start the questions the report comes off the screen.",
        pass: "The milestone asks for a 400-character report summarised with 85% of its key facts, and nine of ten facts is that. The summary itself was not written — this drill asks the facts instead, so a pass is proof that the report was understood, not that a five-sentence summary would be well made.",
        fail: "Six or fewer of ten is at or near chance on facts stated outright, which is a real falsification: the report was not read, whatever the reason. The answers and the text are below, so this report is now for study.",
        between:
          "Neither the pass bar (nine of ten) nor the fail floor (six or fewer) was reached, so nothing is recorded. Seven or eight is a near miss, not an absence.",
      }}
    />
  );
}
