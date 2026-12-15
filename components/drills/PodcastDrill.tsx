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
        pass: "Eight of ten is the pass mark for following a three-minute conversation. This one is scripted and read by two synthesised voices: no crosstalk, no laughter, no third person cutting in. Passing shows you can follow two people talking at natural speed; it does not mean a real podcast is suddenly easy.",
        fail: "Five or fewer of ten means the conversation wasn't followed this time — with four choices per question, guessing alone would get about two and a half. No single question was worth four points. The transcript below is for study; the questions on this recording are answered.",
        between:
          "Six or seven of ten sits between the pass and fail marks, so nothing is recorded either way. Close is not the same as not being able to.",
        transcriptLabel: "Transcript and answers",
      }}
    />
  );
}
