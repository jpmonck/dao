"use client";

import { AudioComprehensionDrill } from "@/components/drills/AudioComprehensionDrill";
import type { PodcastItem } from "@/lib/listening/podcast";
import {
  PODCAST_FAIL,
  PODCAST_PASS,
  PODCAST_POINT,
} from "@/lib/listening/podcast-shared";

/**
 * Ten questions on a three-and-a-half-minute conversation between two people.
 *
 * Two voices, no transcript until the tenth answer, and the questions are about
 * what was said rather than how it was said: a pass is evidence that the exchange
 * was followed, not that every syllable was caught.
 */
export interface PodcastDrillProps {
  item: PodcastItem;
}

export function PodcastDrill({ item }: PodcastDrillProps) {
  return (
    <AudioComprehensionDrill
      item={item}
      questions={item.questions}
      point={PODCAST_POINT}
      band={5}
      passAt={PODCAST_PASS}
      failAt={PODCAST_FAIL}
      copy={{
        noun: "a conversation",
        setting: item.setting,
        hint: "Two speakers, one unbroken recording, no transcript on screen and no line-by-line playback. Pause and replay as much as you like; the transcript appears after the tenth question.",
        pass: "listening.dialogue asks for a three-minute conversation followed at 80% of its points, and eight of ten is that. The conversation is scripted and read by two synthesised voices: no crosstalk, no laughter, no interruptions from a third person. A pass is evidence about following unscripted-speed talk between two people; it is not evidence that a live podcast is now transparent.",
        fail: "Five or fewer of ten is a real falsification — with four options, chance alone is two and a half — and no single question was worth four points, so the conversation was not followed. The transcript below is for study; the questions on this recording are answered.",
        between:
          "Six or seven of ten is above the pass or fail lines both ways, so nothing is recorded. Near is not the same as absent.",
        transcriptLabel: "Transcript and answers",
      }}
    />
  );
}
