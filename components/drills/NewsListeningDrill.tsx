"use client";

import { AudioComprehensionDrill } from "@/components/drills/AudioComprehensionDrill";
import type { BroadcastItem } from "@/lib/listening/news";
import { NEWS_LISTEN_PASS, NEWS_LISTEN_POINT, NEWS_LISTEN_FAIL } from "@/lib/listening/news-shared";

/**
 * Six questions on an unbroken two-minute bulletin.
 *
 * The shell is shared with the conversation drill. What is specific to the news
 * milestone is the copy and the thresholds, so that lives here rather than
 * leaking the word "bulletin" into the generic component.
 */
export interface NewsListeningDrillProps {
  item: BroadcastItem;
}

export function NewsListeningDrill({ item }: NewsListeningDrillProps) {
  return (
    <AudioComprehensionDrill
      item={item}
      questions={item.questions}
      point={NEWS_LISTEN_POINT}
      band={4}
      passAt={NEWS_LISTEN_PASS}
      failAt={NEWS_LISTEN_FAIL}
      copy={{
        noun: "about two minutes",
        hint: "One unbroken bulletin read at natural speed. Pause and replay as much as you like; the transcript appears only after the sixth question.",
        pass: "Five of six is the pass mark for six questions on an unseen two-minute broadcast. This bulletin counts as a good sign, not a habit yet.",
        fail: "Two or fewer of six means the broadcast wasn't followed this time, whatever the reason. The transcript below is for study, not another try — the answers are now on the page.",
        between:
          "You landed between the pass mark (five of six) and the bottom (two or fewer), so nothing is recorded either way. A near miss is not proof you can't do this.",
        transcriptLabel: "Transcript and answers",
      }}
    />
  );
}
