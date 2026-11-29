/**
 * The shared shapes of the speaking loop.
 *
 * The loop is small on purpose: four exchanges between the app and the learner,
 * in one or two authored scenes. What makes it a conversation rather than a
 * read-aloud drill is that the app's next line depends on whether the learner
 * was understood, and that a failure leaves a repair for the next session.
 *
 * Kept free of imports so both the server (content loading) and the browser
 * (speech capture, local evidence) can share the same types without pulling
 * `node:fs` into the client bundle.
 */

export type LoopVerdict = "understood" | "partial" | "unclear" | "empty";

/** What the recogniser heard, and how it compares with the expected answer. */
export interface FailedCharacter {
  char: string;
  typed?: string;
  /** The tone the expected syllable carries, when it could be parsed. */
  tone: number | null;
}

/**
 * One prompt the learner must answer.
 *
 * `expectedHanzi` is the authored reply in the scene, but it is not the only
 * acceptable answer: `accepts` holds prefixes of it (so "我是学生" counts when
 * the full line is "是，我是学生。你好！"), and a yes/no question accepts a bare
 * yes or no. The learner is producing a reply, not reading the line.
 */
export interface SpeakingExchange {
  /**
   * Stable id: `<unitId>.<turnIndex>`. Nine loops of the same line are one item.
   *
   * The separator is `.`, not `#`, so the id survives `isStorableId` in the
   * practice log unchanged; that whitelist sanitises localStorage keys and is
   * deliberately not widened.
   */
  id: string;
  unitId: string;
  sceneTitle: string;
  sceneSetting: string;
  /** The app's line, spoken first. */
  promptHanzi: string;
  promptPinyin: string;
  promptEn: string;
  /** Static clip from `content/generated/dialogue-audio.json`, when present. */
  promptAudio: string | null;
  /** The authored reply role B gives in the dialogue. */
  expectedHanzi: string;
  expectedPinyin: string;
  expectedEn: string;
  expectedAudio: string | null;
  /** Prefixes of the expected line that also count as an answer. */
  accepts: string[];
  /** True when the prompt is a yes/no question, so 是/不是 is a plausible answer. */
  yesNo: boolean;
  /** For name questions: `我叫` / `我姓`, so any name is plausible. */
  acceptPrefix: string | null;
  /**
   * The app's next line when the answer lands. Authorship means it is a line the
   * course already taught, and it is usually the next turn in the same scene.
   * Null at the end of a scene.
   */
  followUpHanzi: string | null;
  followUpPinyin: string | null;
  followUpEn: string | null;
  followUpAudio: string | null;
  /** 1-based position in the loop, for copy and tests. */
  position: number;
}

/** One loop, deterministic for a (band, seed) pair. */
export interface SpeakingPlan {
  band: number;
  seed: number;
  exchanges: SpeakingExchange[];
  /** The scenes the exchanges were drawn from, in order. */
  scenes: Array<{ unitId: string; title: string; setting: string }>;
}

/** The app's response after one utterance. */
export interface AppTurn {
  branch: "advance" | "repair" | "move-on" | "close";
  /** Mandarin the app says, or null when the scene has ended. */
  hanzi: string | null;
  pinyin: string | null;
  /** English gloss/instruction. Never the thing being graded. */
  en: string;
  /** Static clip for an authored line; browser speech is used for model lines. */
  audio: string | null;
  /** Whether to reveal the authored target after the attempt. */
  showModel: boolean;
  /** Exchange index to show next, or null when the loop is over. */
  next: number | null;
}
