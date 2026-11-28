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
        pass: "listening.news asks for six questions on an unseen two-minute broadcast with no transcript, and five of six is that. This is one bulletin; a single bulletin is one observation, not a habit.",
        fail: "Two or fewer of six is a real falsification: the broadcast was not followed, whatever the reason. The transcript below is for study, not another attempt — the answers to this bulletin are now on the page.",
        between:
          "Neither the pass bar (five of six) nor the fail floor (two or fewer) was reached, so nothing is recorded. A near miss is not a claim that the capability is absent.",
        transcriptLabel: "Transcript and answers",
      }}
    />
  );
}
