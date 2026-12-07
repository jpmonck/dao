/**
 * Lesson script builder.
 *
 * Turns a unit from the HSK spine into a deterministic, time-addressed audio
 * lesson. Design follows the evidence summarised in docs/research:
 *
 *  - Within a lesson, recall is spaced on an expanding schedule (5s / 25s / 2m)
 *    because that is what keeps a 15-minute session productive.
 *  - Across days, scheduling is the job of FSRS, not the script. The script
 *    never claims to be the long-term memory mechanism.
 *  - Tone work is perceptual first (identification with multiple exemplars),
 *    then productive. High-variability training needs more than one voice, so
 *    the script alternates narrator/tutor/learner roles deliberately.
 *  - New material is presented in short chunks, then rebuilt backwards, then
 *    used in a response gap. Production is never demanded before perception.
 *
 * Everything here is pure: same unit in, same script out.
 */

import type { CharacterEntry, GrammarPoint, HskBand, Unit, Word } from "@/content/schema";
import type { DialogueInput } from "@/lib/content/dialogues";
import { applyToneSandhi, primaryTone, splitSyllables, tonePairKey, toneSequence } from "@/lib/content/pinyin";
import {
  TONE_TEMPLATES,
  type AudioSegment,
  type AudioSegmentInput,
  type LessonScript,
  type LessonSection,
  type LessonSectionId,
  type LessonTarget,
  type ToneChoice,
} from "@/lib/audio/types";

export interface LessonSources {
  unit: Unit;
  words: Word[];
  grammar: GrammarPoint[];
  characters: CharacterEntry[];
  /** Examples from earlier bands, used for warm-up review. */
  reviewGrammar?: GrammarPoint[];
  /** Words from earlier units of the same band, used for cross-day review. */
  reviewWords?: Word[];
  /**
   * Every word taught before this unit, in syllabus order.
   *
   * Two jobs. It keeps an English prompt unambiguous when a word taught
   * earlier cleans to the same gloss (你 "you" against 你们 "you"), and it is
   * the vocabulary a review sentence may use: "you have heard this before" is
   * false if the line contains a word from a later unit.
   */
  earlierWords?: Word[];
  /** Authored mini-dialogue for this unit, when one exists. */
  dialogue?: DialogueInput | null;
}

// ---------------------------------------------------------------------------
// Timing
// ---------------------------------------------------------------------------

const TONE_LABELS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: "neutral",
  1: "first tone",
  2: "second tone",
  3: "third tone",
  4: "fourth tone",
};

const TONE_CN: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: "轻声",
  1: "一声",
  2: "二声",
  3: "三声",
  4: "四声",
};

function toneChoices(tones: Array<0 | 1 | 2 | 3 | 4>): ToneChoice[] {
  const present = new Set(tones);
  const out: ToneChoice[] = [];
  for (const tone of [1, 2, 3, 4, 0] as const) {
    if (present.has(tone)) {
      out.push({ id: `t${tone}`, label: `${TONE_CN[tone]} · ${TONE_LABELS[tone]}`, tone });
    }
  }
  return out;
}

/** Rough speech duration. Mandarin is ~5.5 characters/second at natural pace. */
function speechMs(text: string, rate = 1): number {
  const chars = Array.from(text).length;
  const base = /^[\u4e00-\u9fff]/.test(text) ? chars * 210 : chars * 62;
  return Math.max(700, Math.round(base / rate));
}

class Timeline {
  private segments: AudioSegment[] = [];
  private clock = 0;
  private section: LessonSectionId = "warmup";
  private readonly sections: LessonSection[] = [];
  private sectionStart = 0;
  private readonly idPrefix: string;

  constructor(idPrefix: string) {
    this.idPrefix = idPrefix;
  }

  begin(section: LessonSectionId): this {
    this.closeSection();
    this.section = section;
    this.sectionStart = this.clock;
    return this;
  }

  private closeSection() {
    if (this.sectionStart < this.clock) {
      this.sections.push({
        id: this.section,
        label: SECTION_LABEL[this.section],
        startMs: this.sectionStart,
        endMs: this.clock,
      });
    }
  }

  add(seg: AudioSegmentInput): this {
    const speech = seg.speak?.text ?? "";
    const speechDuration = speech ? speechMs(speech, seg.speak?.rate ?? 1) : 0;

    // A response gap must not start until the prompt has finished being spoken.
    // Without this the learner loses 1-2 seconds of every gap to the question.
    const expect = seg.expect
      ? { ...seg.expect, leadMs: seg.expect.leadMs ?? speechDuration }
      : undefined;

    const responseWindow = expect ? (expect.leadMs ?? 0) + expect.responseMs : 0;
    const duration = seg.durationMs ?? Math.max(responseWindow, speechDuration, 600);

    const full: AudioSegment = {
      ...seg,
      expect,
      id: `${this.idPrefix}-${this.segments.length}`,
      section: this.section,
      atMs: this.clock,
      durationMs: duration,
      speaker: seg.speaker ?? "narrator",
    };
    this.segments.push(full);
    this.clock += duration;
    return this;
  }

  /** Explicit silence. */
  wait(ms: number, kind: AudioSegmentInput["kind"] = "beat"): this {
    return this.add({ kind, durationMs: ms, speaker: "narrator" });
  }

  /**
   * Every word hanzi this timeline has actually presented or asked for.
   *
   * Used to close the gap between the unit's word list and the lesson: a unit
   * lists every word it owns, but the drills present a subset, and a word that
   * never appears is a word the lesson claimed and never taught.
   */
  presented(): Set<string> {
    const shown = new Set<string>();
    for (const segment of this.segments) {
      const display = segment.display;
      if (display?.kind === "word" && "hanzi" in display && display.hanzi) {
        shown.add(display.hanzi);
      }
      if (segment.expect?.answer) shown.add(segment.expect.answer);
    }
    return shown;
  }

  finish(body: Omit<LessonScript, "segments" | "sections" | "totalMs">): LessonScript {
    this.closeSection();
    return {
      ...body,
      totalMs: this.clock,
      sections: this.sections,
      segments: this.segments,
    };
  }
}

const SECTION_LABEL: Record<LessonSectionId, string> = {
  warmup: "Warm up",
  ear: "Ear",
  mouth: "Mouth",
  tone: "Tone pairs",
  chunk: "Chunks",
  exchange: "Exchange",
  recall: "Recall",
  close: "Close",
};

// ---------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------

function glossOf(word: Word): string {
  return word.meanings[0] ?? "";
}

function cleanGloss(gloss: string): string {
  return gloss.replace(/^to\s+/i, "").replace(/\s*\(.*?\)\s*$/, "").trim();
}

const HAN = /[\u3400-\u9fff]/;

/**
 * True when every Han character in `zh` appears in a word the learner has met.
 *
 * The syllabus files grammar examples under a grammar point, not under a
 * vocabulary level, so a unit-1 point ships 你是哪国人？ and 他会开车吗？ — lines
 * whose words are taught in units 12 and 9. Shadowing or "building" one of
 * those on day one is noise, and review copy that calls it something heard
 * before is a false claim. Character coverage is the honest, cheap test: a
 * word-level segmentation would reject nothing character coverage accepts
 * except compounds whose characters were each met elsewhere, and those are
 * readable enough to shadow.
 */
export function usesOnlyMetVocabulary(zh: string, words: Word[]): boolean {
  const met = new Set<string>();
  for (const word of words) {
    for (const char of Array.from(word.hanzi)) {
      if (HAN.test(char)) met.add(char);
    }
  }
  for (const char of Array.from(zh)) {
    if (HAN.test(char) && !met.has(char)) return false;
  }
  return true;
}

/**
 * English prompts for a set of words, unambiguous within that set.
 *
 * Cleaning turns 你 into "you" and 您 into "you", 元 into "yuan" and 块 into
 * "yuan", 分 into "minute" and 分钟 into "minute". The learner then hears one
 * English word, is asked to say it in Mandarin, and either answer is marked
 * right — which teaches nothing. When two words in a lesson clean to the same
 * gloss, both keep their parenthetical: "you (informal)" against "you (polite)"
 * is answerable. Words whose glosses are identical even then are a curation
 * problem, not a cleaning one.
 */
export function promptGlosses(words: Word[]): Map<string, string> {
  const counts = new Map<string, number>();
  for (const word of words) {
    const key = cleanGloss(glossOf(word)).toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const out = new Map<string, string>();
  for (const word of words) {
    const key = cleanGloss(glossOf(word)).toLowerCase();
    const prompt =
      (counts.get(key) ?? 0) > 1
        ? glossOf(word).replace(/^to\s+/i, "").trim()
        : cleanGloss(glossOf(word));
    out.set(word.id, prompt);
  }
  return out;
}

/**
 * Rebuild a sentence backwards: the last chunk is taught first, then extended
 * leftwards. Pimsleur's backwards build-up targets prosody and final particles,
 * which is where learners most often lose the tone contour.
 */
function backwardChunks(sentence: string, maxChunks = 3): string[] {
  const chars = Array.from(sentence);
  if (chars.length <= 5) return [sentence];
  const chunks = Math.min(maxChunks, Math.max(2, Math.round(chars.length / 6)));
  const size = Math.ceil(chars.length / chunks);
  const parts: string[] = [];
  for (let i = chars.length; i > 0; i -= size) {
    parts.push(chars.slice(Math.max(0, i - size), i).join(""));
  }
  return parts; // rightmost first
}

function sentenceToneHint(sentence: string): string {
  const chars = Array.from(sentence).filter((c) => /[\u4e00-\u9fff]/.test(c));
  return chars.slice(0, 6).join("");
}

// ---------------------------------------------------------------------------
// Builder
// ---------------------------------------------------------------------------

/**
 * Word budget per band. Teaching a word properly (model, immediate production,
 * two retests at expanding gaps) costs roughly 30 seconds, so the budget is
 * derived from the target length rather than from the raw unit size.
 */
const TEACH_BUDGET: Record<HskBand, number> = {
  1: 20,
  2: 22,
  3: 30,
  4: 38,
  5: 45,
  6: 52,
  7: 62,
};

export function buildLessonScript(sources: LessonSources): LessonScript {
  const { unit, words, grammar } = sources;
  const band = unit.band as HskBand;
  const earlierWords = sources.earlierWords ?? [];
  /** Everything the learner could already have met by the end of this unit. */
  const metWords = [...earlierWords, ...words];
  const targets: LessonTarget[] = words.map((w) => ({
    wordId: w.id,
    hanzi: w.hanzi,
    pinyin: w.pinyin,
    gloss: glossOf(w),
    tone: primaryTone(w.pinyin),
  }));

  const prompts = promptGlosses([...words, ...earlierWords]);

  const t = new Timeline(unit.id);

  // ---- Warm up ------------------------------------------------------------
  t.begin("warmup");
  t.add({
    kind: "scene",
    speaker: "narrator",
    speak: {
      text: `Unit ${unit.index}. ${unit.scenario}.`,
      lang: "en",
      role: "narrator",
    },
    display: { kind: "scene", scene: unit.scenario, hanzi: unit.subtitle, gloss: unit.canDo[0] },
    durationMs: 5200,
  });
  t.add({
    kind: "narrate",
    speaker: "narrator",
    speak: {
      text: `By the end you will recognise ${words.length} new words and handle this situation without translating in your head. No writing yet. Just listen and answer out loud.`,
      lang: "en",
    },
    durationMs: 9000,
  });

  // Review: one sentence from an earlier band, if available. It may only use
  // words from earlier units — the tutor says "you have heard this before".
  const reviewSentence = firstExample(sources.reviewGrammar, earlierWords);
  if (reviewSentence) {
    t.add({
      kind: "recall",
      speaker: "tutor",
      speak: { text: reviewSentence.zh, lang: "zh", rate: 0.9 },
      display: { kind: "sentence", hanzi: reviewSentence.zh, gloss: reviewSentence.en ?? undefined },
      audioKey: `s:${reviewSentence.zh}`,
      prompt: "You have heard this before. Say it with me.",
    });
    t.wait(2400);
    t.add({
      kind: "summary",
      speaker: "narrator",
      speak: { text: "Good. Now the new material.", lang: "en" },
      durationMs: 2400,
    });
  }

  // Review: words from earlier units. Retrieval, not recognition: English in,
  // Mandarin out. This is the block that makes short units worth returning to.
  const reviewWords = (sources.reviewWords ?? []).slice(0, 6);
  if (reviewWords.length > 0) {
    t.add({
      kind: "narrate",
      speak: {
        text: `Before the new words, ${reviewWords.length} from the last few days. If you have to think, that is fine.`,
        lang: "en",
      },
      durationMs: 5400,
    });
    for (const word of reviewWords) {
      t.add({
        kind: "recall",
        speaker: "narrator",
        prompt: prompts.get(word.id) ?? cleanGloss(glossOf(word)),
        speak: { text: prompts.get(word.id) ?? cleanGloss(glossOf(word)), lang: "en" },
        display: { kind: "none" },
        expect: { responseMs: 3600, answer: word.hanzi, pinyin: word.pinyin, gloss: glossOf(word) },
      });
      t.add({
        kind: "reveal",
        speaker: "tutor",
        speak: { text: word.hanzi, lang: "zh", rate: 0.95 },
        display: { kind: "word", hanzi: word.hanzi, pinyin: word.pinyin, gloss: glossOf(word) },
        audioKey: word.audioKey,
        durationMs: 1900,
      });
    }
  }

  // ---- Ear: tone identification ------------------------------------------
  t.begin("ear");
  const earWords = pickEvenly(toneAskingWords(words), Math.min(4, words.length));
  t.add({
    kind: "narrate",
    speak: {
      text: "First, your ears. You will hear one word. Decide which tone you heard. Do not guess from the meaning, listen to the pitch.",
      lang: "en",
    },
    durationMs: 7200,
  });

  for (const word of earWords) {
    const tone = primaryTone(word.pinyin);
    t.add({
      kind: "toneTrial",
      speaker: "tutor",
      speak: { text: word.hanzi, lang: "zh", rate: 0.85 },
      display: {
        kind: "tone",
        character: word.hanzi,
        tone,
        showAnswer: false,
        hint: "Which tone?",
      },
      expect: {
        responseMs: 4200,
        answer: word.pinyin,
        pinyin: word.pinyin,
        gloss: glossOf(word),
        tone,
        choices: toneChoices([1, 2, 3, 4, 0]),
      },
      audioKey: word.audioKey,
    });
    t.add({
      kind: "reveal",
      speaker: "narrator",
      speak: { text: `${TONE_LABELS[tone]}.`, lang: "en" },
      display: {
        kind: "word",
        hanzi: word.hanzi,
        pinyin: word.pinyin,
        gloss: glossOf(word),
        tone,
        showAnswer: true,
      },
      toneTemplate: TONE_TEMPLATES[tone],
      durationMs: 3400,
    });
    t.add({
      kind: "repeat",
      speaker: "tutor",
      speak: { text: word.hanzi, lang: "zh", rate: 0.8 },
      audioKey: word.audioKey,
      prompt: "Now say it. Match the pitch curve.",
      durationMs: 3000,
    });
  }

  // ---- Mouth: backward build-up ------------------------------------------
  t.begin("mouth");
  const buildSentence = chooseSentence(grammar, metWords, sources.dialogue);
  t.add({
    kind: "narrate",
    speak: {
      text: "Now your mouth. We build the sentence from the end, the way you actually produce it under pressure.",
      lang: "en",
    },
    durationMs: 6600,
  });

  if (buildSentence) {
    const chunks = backwardChunks(buildSentence.zh);
    let assembled = "";
    chunks.forEach((chunk, index) => {
      assembled = chunk + assembled;
      t.add({
        kind: index === 0 ? "model" : "chunk",
        speaker: "tutor",
        speak: { text: chunk, lang: "zh", rate: 0.78 },
        display: {
          kind: "sentence",
          hanzi: assembled,
          pinyin: undefined,
          gloss: index === 0 ? buildSentence.en ?? undefined : undefined,
        },
        audioKey: `s:${chunk}`,
        prompt: index === 0 ? "Listen, then repeat." : "Add the front. Say the whole line.",
      });
      t.wait(2600);
    });
    t.add({
      kind: "summary",
      speaker: "narrator",
      speak: {
        // Glosses usually end in their own full stop: "I am a student."
        text: buildSentence.en
          ? `That means: ${buildSentence.en.replace(/[.!?]+$/, "")}.`
          : "That is the whole line.",
        lang: "en",
      },
      display: { kind: "sentence", hanzi: buildSentence.zh, gloss: buildSentence.en ?? undefined },
      durationMs: 4800,
    });
  } else {
    const word = words[0];
    if (word) {
      t.add({
        kind: "model",
        speaker: "tutor",
        speak: { text: word.hanzi, lang: "zh", rate: 0.72 },
        display: { kind: "word", hanzi: word.hanzi, pinyin: word.pinyin, gloss: glossOf(word) },
        audioKey: word.audioKey,
        prompt: "Say it slowly, then at speed.",
      });
      t.wait(3000);
    }
  }

  // ---- Tone pairs --------------------------------------------------------
  t.begin("tone");
  const pairWords = pickTonePairs(words, 3);
  t.add({
    kind: "narrate",
    speak: {
      text: "Tone pairs. Most tone mistakes happen at the join between two syllables, not inside one.",
      lang: "en",
    },
    durationMs: 6200,
  });

  for (const word of pairWords) {
    const tones = toneSequence(word.pinyin);
    const sandhi = applyToneSandhi(tones);
    const changed = sandhi.some((tone, i) => tone !== tones[i]);
    t.add({
      kind: "contrast",
      speaker: "tutor",
      speak: { text: word.hanzi, lang: "zh", rate: 0.7 },
      display: {
        kind: "word",
        hanzi: word.hanzi,
        pinyin: word.pinyin,
        gloss: glossOf(word),
        hint: `tone pair ${tonePairKey(word.pinyin)}`,
      },
      toneTemplate: TONE_TEMPLATES[primaryTone(word.pinyin)],
      audioKey: word.audioKey,
      prompt: changed
        ? `Note: written ${tones.join("-")}, spoken ${sandhi.join("-")} because of third-tone sandhi.`
        : "Copy the contour exactly, including the drop.",
    });
    t.wait(3200);
  }

  // ---- Chunks: vocabulary with expanding recall --------------------------
  t.begin("chunk");
  const budget = TEACH_BUDGET[band] ?? 20;
  const ordered = pickTeachOrder(words);
  const coreWords = ordered.slice(0, Math.min(budget, ordered.length));
  t.add({
    kind: "narrate",
    speak: {
      text: `${coreWords.length} words to keep. I will come back to each one at longer gaps, so expect to forget one or two. That is the point.`,
      lang: "en",
    },
    durationMs: 6000,
  });

  // Expanding-gap queue: each word is re-tested 1, 3 and 7 items later, which
  // in a 15-minute lesson lands near 25 seconds, 2 minutes and 4 minutes.
  const RETEST_GAPS = [1, 3, 7];
  const tested = new Map<number, number>(); // word index -> number of retests done

  coreWords.forEach((word, index) => {
    // Teach
    t.add({
      kind: "model",
      speaker: "tutor",
      speak: { text: word.hanzi, lang: "zh", rate: 0.85 },
      display: { kind: "word", hanzi: word.hanzi, pinyin: word.pinyin, gloss: glossOf(word), tone: primaryTone(word.pinyin) },
      audioKey: word.audioKey,
      prompt: "Listen and repeat.",
    });
    t.wait(2400);

    // Immediate production
    t.add({
      kind: "prompt",
      speaker: "narrator",
      prompt: `Say: ${prompts.get(word.id) ?? cleanGloss(glossOf(word))}`,
      speak: { text: `Say: ${prompts.get(word.id) ?? cleanGloss(glossOf(word))}`, lang: "en" },
      expect: { responseMs: 4200, answer: word.hanzi, pinyin: word.pinyin, gloss: glossOf(word) },
      display: { kind: "none" },
    });
    t.add({
      kind: "repeat",
      speaker: "tutor",
      speak: { text: word.hanzi, lang: "zh", rate: 0.9 },
      audioKey: word.audioKey,
      durationMs: 2000,
    });

    // Retest anything now due
    for (const gap of RETEST_GAPS) {
      const targetIndex = index - gap;
      if (targetIndex < 0) continue;
      const done = tested.get(targetIndex) ?? 0;
      if (done >= RETEST_GAPS.indexOf(gap) + 1) continue;
      const target = coreWords[targetIndex];
      if (!target) continue;
      tested.set(targetIndex, done + 1);
      t.add({
        kind: "recall",
        speaker: "narrator",
        prompt: `Earlier: ${prompts.get(target.id) ?? cleanGloss(glossOf(target))}`,
        speak: { text: `Again: ${prompts.get(target.id) ?? cleanGloss(glossOf(target))}`, lang: "en" },
        expect: { responseMs: 3600, answer: target.hanzi, pinyin: target.pinyin, gloss: glossOf(target) },
        display: { kind: "none" },
      });
    }
  });

  // Final pass over anything never retested.
  coreWords.forEach((word, index) => {
    if ((tested.get(index) ?? 0) > 0) return;
    t.add({
      kind: "recall",
      speaker: "narrator",
      prompt: `Once more: ${prompts.get(word.id) ?? cleanGloss(glossOf(word))}`,
      speak: { text: `Once more: ${prompts.get(word.id) ?? cleanGloss(glossOf(word))}`, lang: "en" },
      expect: { responseMs: 3600, answer: word.hanzi, pinyin: word.pinyin, gloss: glossOf(word) },
      display: { kind: "none" },
    });
  });

  // ---- Exchange ----------------------------------------------------------
  t.begin("exchange");

  // Shadowing: full sentences at natural speed. Perception of connected speech
  // is a separate skill from word recognition, so it gets its own block.
  const shadowSentences = grammar
    .flatMap((g) => g.examples)
    .filter(
      (e) =>
        e.zh &&
        isSpeakableExample(e.zh) &&
        Array.from(e.zh).length >= 4 &&
        usesOnlyMetVocabulary(e.zh, metWords),
    )
    .slice(0, 4);

  if (shadowSentences.length > 0) {
    t.add({
      kind: "narrate",
      speak: {
        text: "Connected speech. Do not pause the audio. Speak along a half-beat behind me, even if you are wrong.",
        lang: "en",
      },
      durationMs: 6800,
    });
    for (const sentence of shadowSentences) {
      t.add({
        kind: "model",
        speaker: "tutor",
        speak: { text: sentence.zh, lang: "zh", rate: 1 },
        display: { kind: "sentence", hanzi: sentence.zh, gloss: sentence.en ?? undefined, hint: "Shadow at speed" },
        audioKey: `s:${sentence.zh}`,
        prompt: "Shadow.",
      });
      t.wait(2600);
      t.add({
        kind: "repeat",
        speaker: "tutor",
        speak: { text: sentence.zh, lang: "zh", rate: 0.85 },
        audioKey: `s:${sentence.zh}`,
        prompt: "Again, slower. Then once more at speed on your own.",
      });
      t.wait(3400);
    }
  }

  const exchange = buildExchange(words, grammar, sources.dialogue, metWords);
  t.add({
    kind: "narrate",
    speak: {
      text: "Real exchange. I ask, you answer. Long answers are fine. Silence is fine. Do not switch to English.",
      lang: "en",
    },
    durationMs: 7000,
  });
  for (const turn of exchange) {
    t.add({
      kind: "exchange",
      speaker: turn.speaker === "you" ? "learner" : "tutor",
      speak: turn.speaker === "you" ? undefined : { text: turn.zh, lang: "zh", rate: 0.92 },
      display: { kind: "sentence", hanzi: turn.speaker === "you" ? undefined : turn.zh, gloss: turn.speaker === "you" ? undefined : turn.en ?? undefined },
      audioKey: turn.speaker === "you" ? undefined : `s:${turn.zh}`,
      prompt: turn.speaker === "you" ? turn.prompt : undefined,
      expect: turn.speaker === "you" ? { responseMs: turn.ms, answer: turn.model, gloss: turn.en ?? undefined } : undefined,
    });
    if (turn.speaker === "tutor") t.wait(1800);
  }

  // ---- Recall ------------------------------------------------------------
  t.begin("recall");
  const recallWords = pickEvenly(words, Math.min(5, words.length));
  t.add({
    kind: "narrate",
    speak: { text: "No prompts in Chinese now. English in, Mandarin out.", lang: "en" },
    durationMs: 4400,
  });
  for (const word of recallWords) {
    t.add({
      kind: "recall",
      speaker: "narrator",
      prompt: prompts.get(word.id) ?? cleanGloss(glossOf(word)),
      speak: { text: prompts.get(word.id) ?? cleanGloss(glossOf(word)), lang: "en" },
      display: { kind: "none" },
      expect: { responseMs: 4000, answer: word.hanzi, pinyin: word.pinyin, gloss: glossOf(word) },
    });
    t.add({
      kind: "reveal",
      speaker: "tutor",
      speak: { text: word.hanzi, lang: "zh", rate: 0.9 },
      display: { kind: "word", hanzi: word.hanzi, pinyin: word.pinyin, gloss: glossOf(word) },
      audioKey: word.audioKey,
      durationMs: 2200,
    });
  }

  // ---- Every listed word, once -------------------------------------------
  //
  // A unit page lists every word the unit owns, but the drills present a subset.
  // In bands 1-4 the shortfall is a handful — 0, 0, 2, then 9 at worst — so those
  // words get one presentation each rather than a promise that quietly does not
  // hold: twelve words is thirty-five seconds, against a twenty-minute lesson.
  // Above that the shortfall is structural (a Band 7 unit lists 140 and presents
  // under 70), so it is disclosed in the opening line instead of doubling the
  // lesson length.
  const CLOSE_THE_GAP_MAX = 12;
  const missing = words.filter((word) => !t.presented().has(word.hanzi));
  if (missing.length > 0 && missing.length <= CLOSE_THE_GAP_MAX) {
    // No `begin` here: the recall section is already open, and opening it again
    // emits a second section with the same id, which the rail renders twice.
    t.add({
      kind: "narrate",
      speak: {
        text: `${missing.length === 1 ? "One word" : `${missing.length} words`} from this unit has not come up yet. Once each, and then you are done.`,
        lang: "en",
      },
      durationMs: 3800,
    });
    for (const word of missing) {
      t.add({
        kind: "reveal",
        speaker: "tutor",
        speak: { text: word.hanzi, lang: "zh", rate: 0.9 },
        display: { kind: "word", hanzi: word.hanzi, pinyin: word.pinyin, gloss: glossOf(word) },
        audioKey: word.audioKey,
        durationMs: 2600,
      });
    }
  }

  // ---- Close -------------------------------------------------------------
  t.begin("close");
  t.add({
    kind: "summary",
    speaker: "narrator",
    speak: {
      text: `That is unit ${unit.index}. ${words.length} words, ${grammar.length || "no new"} grammar pattern${grammar.length === 1 ? "" : "s"}. These now go into your review queue on a schedule, so nothing here depends on you remembering today.`,
      lang: "en",
    },
    display: {
      kind: "summary",
      hanzi: unit.title,
      gloss: `${words.length} words · ${grammar.length} grammar · ${unit.targetMinutes} min`,
    },
    durationMs: 11000,
  });

  const script = t.finish({
    id: `lesson-${unit.id}`,
    unitId: unit.id,
    band,
    title: unit.title,
    subtitle: unit.subtitle,
    scenario: unit.scenario,
    goal: unit.canDo[0] ?? "Handle the scenario",
    canDo: unit.canDo,
    targets,
    grammar: grammar.map((g) => ({
      id: g.id,
      title: g.title,
      pattern: g.pattern,
      // The lesson summary must not print a sentence the learner cannot read.
      // When every official example for the point uses later vocabulary, show
      // nothing rather than a disclosure the lesson has no room to explain.
      example:
        g.examples.find((e) => e.zh && usesOnlyMetVocabulary(e.zh, metWords))?.zh ?? null,
    })),
  });

  /**
   * Words the lesson actually presents, not the ones the unit lists.
   *
   * Band 2 lists ten words and presents all ten. Band 7 lists 139 and presents
   * 68, because 139 words is 25 minutes of explanation before any practice. The
   * opening line used to promise the whole list regardless, which made the first
   * sentence of roughly half the Band 7 lessons false.
   */
  const presented = new Set<string>();
  for (const segment of script.segments) {
    const display = segment.display;
    if (display?.kind === "word" && "hanzi" in display && display.hanzi) {
      presented.add(display.hanzi);
    }
    const answer = segment.expect?.answer;
    if (answer) presented.add(answer);
  }
  const taught = words.filter((word) => presented.has(word.hanzi));

  if (taught.length < words.length) {
    // The full list is on the unit page, so say where the rest is rather than
    // implying the lesson covers it. The learner can then choose to read the
    // remaining words instead of wondering why they never came up.
    const opening = script.segments.find(
      (segment) => segment.kind === "narrate" && segment.speak?.text?.includes("you will recognise"),
    );
    if (opening?.speak) {
      opening.speak.text =
        `This unit has ${words.length} new words. This lesson works through ${taught.length} of them, and the rest are listed on the unit page. No writing yet. Just listen and answer out loud.`;
      // English narration has no recorded clip — the player uses browser speech —
      // so the length just needs to stay plausible for the new sentence.
      opening.durationMs = Math.max(7000, Math.round(opening.speak.text.length * 55));
    }
  }

  return script;
}

// ---------------------------------------------------------------------------
// Selection helpers (deterministic, no RNG)
// ---------------------------------------------------------------------------

function pickEvenly<T>(items: T[], count: number): T[] {
  if (items.length <= count) return [...items];
  const step = items.length / count;
  const out: T[] = [];
  for (let i = 0; i < count; i += 1) out.push(items[Math.floor(i * step)]);
  return out;
}

/**
 * Words that can carry a "which tone did you hear?" question.
 *
 * A trial plays the whole word and accepts one answer, so 大家 (4-1) is not
 * askable: the learner who hears a fall then a rise can honestly answer either
 * four or one and be marked wrong. Only words whose syllables all share one
 * tone, plus single syllables, are used; if a unit has none, the drills fall
 * back to its own words rather than inventing an ambiguous item.
 *
 * Sandhi is the second way the same trap appears: 你好 is written 3-3 but the
 * recording says ní hǎo, so the printed answer (3) is not the pitch the learner
 * just heard. Any word whose spoken tones differ from its written tones is out,
 * even when every written syllable agrees.
 */
export function toneAskingWords(words: Word[]): Word[] {
  const askable = (word: Word): boolean => {
    const tones = toneSequence(word.pinyin).filter((tone) => tone !== 0);
    if (tones.length === 0) return false;
    if (!tones.every((tone) => tone === tones[0])) return false;
    const spoken = applyToneSandhi(toneSequence(word.pinyin)).filter((tone) => tone !== 0);
    return spoken.length === tones.length && spoken.every((tone, index) => tone === tones[index]);
  };

  const same = words.filter(askable);
  if (same.length > 0) return same;

  // Falling back to the unit's own words is only safe while the words are
  // sandhi-stable; a unit of nothing but 3-3 pairs still yields a single-answer
  // trial from its single syllables.
  const stable = words.filter((word) => {
    const tones = toneSequence(word.pinyin);
    const spoken = applyToneSandhi(tones);
    return tones.length === spoken.length && tones.every((tone, index) => tone === spoken[index]);
  });
  return stable.length > 0 ? stable : words;
}

function pickCoreWords(words: Word[], count: number): Word[] {
  // Prefer words whose gloss is short enough to prompt in English.
  const usable = words.filter((w) => glossOf(w).length > 0 && cleanGloss(glossOf(w)).length <= 28);
  return pickEvenly(usable.length >= count ? usable : words, Math.min(count, words.length));
}

/**
 * Teaching order: frequent, short, and concrete words first. Frequency data is
 * sparse for the newest syllabus entries, so unknown frequency sorts last.
 */
function pickTeachOrder(words: Word[]): Word[] {
  return [...words].sort((a, b) => {
    const fa = a.frequency ?? Number.MAX_SAFE_INTEGER;
    const fb = b.frequency ?? Number.MAX_SAFE_INTEGER;
    if (fa !== fb) return fa - fb;
    return a.hanzi.length - b.hanzi.length;
  });
}

function pickTonePairs(words: Word[], count: number): Word[] {
  const pairs = words.filter((w) => w.tones.length >= 2);
  return pickEvenly(pairs.length > 0 ? pairs : words, Math.min(count, (pairs.length > 0 ? pairs : words).length));
}

function chooseSentence(
  grammar: GrammarPoint[],
  metWords: Word[] = [],
  dialogue: DialogueInput | null | undefined = null,
): { zh: string; en: string | null } | null {
  for (const point of grammar) {
    const example = point.examples.find(
      (e) =>
        e.zh &&
        Array.from(e.zh).length >= 4 &&
        isSpeakableExample(e.zh) &&
        usesOnlyMetVocabulary(e.zh, metWords),
    );
    if (example) return example;
  }

  // Every official example for this unit uses a word the learner has not met.
  // The authored dialogue is written to the unit's own vocabulary, so a line
  // from it is a better model than a sentence from unit 12. Character coverage
  // is still checked: the dialogue constraint is word-level, and a name or a
  // stray character can fall outside the met set.
  if (dialogue) {
    const turn = dialogue.turns.find(
      (candidate) =>
        Array.from(candidate.hanzi).length >= 4 &&
        isSpeakableExample(candidate.hanzi) &&
        usesOnlyMetVocabulary(candidate.hanzi, metWords),
    );
    if (turn) return { zh: turn.hanzi, en: turn.en };
  }

  return null;
}

/**
 * Is this grammar example something a person would actually say?
 *
 * The syllabus prints examples that are tables, not speech: 两点、七点零五、
 * 九点二十（分）、十点半 and 2022年2月4日. Speaking one of those at a beginner and
 * calling it review teaches nothing — there is no intonation to copy and no
 * situation to attach it to. Only utterances qualify.
 */
export function isSpeakableExample(zh: string): boolean {
  const text = zh.trim();
  if (!text) return false;
  // Parentheses mark alternatives in a reference table, never in speech.
  if (/[（）()]/.test(text)) return false;
  // Digits mean a date or figure lifted from a table: 2022年2月4日.
  if (/[0-9０-９]/.test(text)) return false;
  const isSentence = /[。！？!?]$/.test(text);
  // A run of forms separated by 、 or many commas is a paradigm, not a line.
  if (text.includes("、")) return isSentence;
  if (!isSentence && (text.match(/，/g) ?? []).length > 0) return false;
  return true;
}

function firstExample(
  grammar: GrammarPoint[] | undefined,
  metWords: Word[],
): { zh: string; en: string | null } | null {
  if (!grammar) return null;
  for (const point of grammar) {
    const example = point.examples.find(
      (e) => e.zh && isSpeakableExample(e.zh) && usesOnlyMetVocabulary(e.zh, metWords),
    );
    if (example) return example;
  }
  return null;
}

interface ExchangeTurn {
  speaker: "tutor" | "you";
  zh: string;
  en: string | null;
  prompt?: string;
  model?: string;
  ms: number;
}

/**
 * Build a short exchange.
 *
 * Preference order:
 *  1. An authored dialogue for the unit (vocabulary-constrained, verified).
 *  2. Official grammar example sentences, used as tutor lines with word-level
 *     production as the learner's lines.
 *
 * Chinese is never invented here. Whatever we do not have authored, we take
 * from the official syllabus.
 */
function buildExchange(
  words: Word[],
  grammar: GrammarPoint[],
  dialogue: DialogueInput | null | undefined,
  metWords: Word[],
): ExchangeTurn[] {
  if (dialogue && dialogue.turns.length > 0) {
    const turns: ExchangeTurn[] = [];
    for (const turn of dialogue.turns) {
      if (turn.speaker === "B") {
        // The learner takes B's side. The model answer is what B actually said,
        // so the reveal is a real, verified line rather than a guess.
        turns.push({
          speaker: "you",
          zh: "",
          en: turn.en,
          prompt: `Your turn. ${turn.en}`,
          model: turn.hanzi,
          ms: Math.max(4000, Array.from(turn.hanzi).length * 900),
        });
        turns.push({
          speaker: "tutor",
          zh: turn.hanzi,
          en: turn.en,
          ms: 0,
        });
      } else {
        turns.push({ speaker: "tutor", zh: turn.hanzi, en: turn.en, ms: 0 });
      }
    }
    return turns;
  }

  const questions: { zh: string; en: string | null }[] = [];
  for (const point of grammar) {
    for (const example of point.examples) {
      if (
        example.zh &&
        example.zh.includes("？") &&
        isSpeakableExample(example.zh) &&
        usesOnlyMetVocabulary(example.zh, metWords)
      ) {
        questions.push(example);
      }
    }
  }

  const turns: ExchangeTurn[] = [];
  const question = questions[0];
  if (question) {
    turns.push({
      speaker: "tutor",
      zh: question.zh,
      en: question.en,
      ms: 0,
    });
  }

  const answerWord = words[Math.floor(words.length / 2)] ?? words[0];
  if (answerWord) {
    turns.push({
      speaker: "you",
      zh: "",
      en: glossOf(answerWord),
      prompt: `Answer using ${answerWord.hanzi}.`,
      model: answerWord.hanzi,
      ms: 6000,
    });
  }

  if (questions[1]) {
    turns.push({ speaker: "tutor", zh: questions[1].zh, en: questions[1].en, ms: 0 });
    const last = words[words.length - 1];
    if (last) {
      turns.push({
        speaker: "you",
        zh: "",
        en: glossOf(last),
        prompt: `Answer, and add ${last.hanzi} if it fits.`,
        model: last.hanzi,
        ms: 7000,
      });
    }
  }

  if (turns.length === 0) {
    for (const word of words.slice(0, 2)) {
      turns.push({
        speaker: "you",
        zh: "",
        en: glossOf(word),
        prompt: `Say ${word.hanzi} as if you meant it.`,
        model: word.hanzi,
        ms: 4000,
      });
    }
  }

  return turns;
}

/** Total characters in a script, for audio cost estimation. */
export function scriptCharacterCount(script: LessonScript): number {
  let total = 0;
  for (const segment of script.segments) {
    if (segment.speak?.text) total += Array.from(segment.speak.text).length;
  }
  return total;
}

/** Unique audio keys, for the pre-generation job. */
export function scriptAudioKeys(script: LessonScript): string[] {
  const keys = new Set<string>();
  for (const segment of script.segments) {
    if (segment.audioKey && segment.speak?.text) keys.add(segment.audioKey);
  }
  return Array.from(keys).sort();
}

export { splitSyllables };
