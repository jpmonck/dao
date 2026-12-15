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
        pass: "Nine of ten is the pass mark for picking out the key facts in a 400-character report. You didn't write the summary yourself — this drill checks the facts instead — so passing shows the report was understood, not that you could write a tidy five-sentence summary.",
        fail: "Six or fewer of ten is about what guessing would get on facts stated outright, so the report wasn't read this time, whatever the reason. The answers and the text are below, so this report is now for study.",
        between:
          "You landed between the pass mark (nine of ten) and the bottom mark (six or fewer), so nothing is recorded either way. Seven or eight is a near miss, not a failure.",
      }}
    />
  );
}
