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
import { buildLexicon, segment, type Lexicon } from "@/lib/reading/segment";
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
   * The whole syllabus, used only to place word boundaries in a sentence.
   *
   * Segmenting with the learner's own vocabulary split 里面 into 里 + 面,
   * because 里面 is not taught until later, and the backward build then asked
   * the learner to say "面有什么". Word boundaries are a property of Chinese,
   * not of what the learner knows yet, so this uses the full list.
   */
  syllabusWords?: Word[];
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
  /**
   * The review line to open with, chosen by the caller so that it can see the
   * previous unit. Absent in tests that build one lesson in isolation.
   */
  openingLine?: { zh: string; en: string | null } | null;
}

// ---------------------------------------------------------------------------
// Timing
// ---------------------------------------------------------------------------

/**
 * The last thing the lesson says.
 *
 * It has to be true of the words only: the review deck holds words, and the
 * grammar points are read on the unit page, never scheduled for recall. It
 * also has to not be the same sentence every night, so the ending rotates by
 * unit with the unit's own title in it.
 */
function closeLine(unit: Unit, wordCount: number, grammarCount: number): string {
  // The narration is spoken with an English voice, so the unit's Chinese title
  // stays on screen (the summary display shows it) and out of the audio: an
  // English voice reading 快开学了 is noise, not a title.
  const endings = [
    `That is unit ${unit.index}. ${wordCount} words are now in your review queue on a schedule, so nothing here depends on you remembering today.`,
    `Unit ${unit.index} is done. ${wordCount} words are on a review schedule; you do not have to hold them today.`,
    `That is unit ${unit.index}. ${wordCount} words are scheduled for review, so today's work is done.`,
    `End of unit ${unit.index}. ${wordCount} words now come back to you on a schedule — none of this rests on remembering it tonight.`,
    `That is unit ${unit.index}. ${wordCount} words have gone into your review queue on a schedule, so today's learning is already safe.`,
  ];
  const ending = endings[unit.index % endings.length] ?? endings[0]!;
  if (grammarCount === 0) return ending;
  const pattern = grammarCount === 1 ? "pattern" : "patterns";
  const verb = grammarCount === 1 ? "is" : "are";
  return `${ending} The ${grammarCount} grammar ${pattern} from this unit ${verb} written out on the unit page whenever you want to look.`;
}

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

/** Dictionary part-of-speech tags are not meaning: "(pronoun) this; these". */
const PART_OF_SPEECH =
  /^\((?:pronoun|adverb|adjective|noun|verb|conjunction|preposition|particle|interjection|numeral|measure word|classifier|auxiliary|suffix|prefix|onomatopoeia|idiom|surname|name|literary|informal|formal|colloquial|dialect|euphemism|courteous|honorific|archaic|old|loanword|tw|jocular|vulgar|slang|abbreviation|neologism|numeric)\)\s*/i;

/** Words that mark a bracket as a usage note rather than part of the meaning. */
const USAGE_NOTE =
  /\b(?:only|used|before|after|often|usually|as opposed|instead|esp\.|especially|lit\.|literal|fig\.|figurative|when|if|in questions|rhetorical)\b/i;

/**
 * A spoken English cue never contains Han characters.
 *
 * The narrator is an English voice, so a bracket like "(正在)" is either
 * mangled or read as a different language, and the prompt is printed in the
 * four-second answer window, so characters from the dictionary's own gloss
 * hand the learner the answer ("Say: abbr. for 体格检查" for 体检). Cross-
 * references and usage notes are meaning on the word card and noise in a cue.
 */
function withoutHan(text: string): string {
  return text
    .replace(/\s*\([^()]*[\u3400-\u9fff][^()]*\)/g, " ")
    .replace(/\s*\[[^\]]*\d[^\]]*\]/g, " ")
    .replace(/\s*[\u3400-\u9fff|]+/g, " ")
    .replace(/\s+([;,.;:!?])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function cleanGloss(gloss: string): string {
  // "to read out; to read aloud" is one meaning, and the second "to" is noise
  // in a spoken cue: "Say: read out; to read aloud".
  const base = gloss
    .replace(/(^|;\s*)to\s+/gi, "$1")
    .replace(PART_OF_SPEECH, "")
    .trim();
  // A trailing parenthetical is a usage note only when it is one: "(before
  // predicates only)", "(as opposed to informal 你)". Stripping every trailing
  // bracket also deleted grammar the prompt needs: 你们 is "you (plural)", and
  // "you" tells a beginner nothing about which 你 to say. Short brackets are
  // part of the meaning and stay.
  const note = base.match(/\s*\((.*?)\)\s*$/);
  if (note && ((note[1]?.length ?? 0) > 12 || USAGE_NOTE.test(note[1] ?? ""))) {
    // Register is meaning, not usage. 您 is "you (courteous, as opposed to
    // informal 你)"; dropping the whole note leaves "you", which is exactly the
    // word the learner must not use with a teacher.
    const register = /courteous|polite/i.test(note[1] ?? "")
      ? " (polite)"
      : /informal|colloquial/i.test(note[1] ?? "")
        ? " (informal)"
        : "";
    const stripped = base.replace(/\s*\(.*?\)\s*$/, "").trim();
    if (stripped.length > 0) return withoutHan(`${stripped}${register}`);
  }
  return withoutHan(base);
}

/**
 * A gloss short enough to say out loud as a cue.
 *
 * The dictionary writes 吗 as "question particle for yes-no questions" and 的
 * as "possessive particle". That is the right amount of information on a
 * vocabulary page and the wrong amount in an instruction the learner has four
 * seconds to act on, so a cue keeps the first clause and drops the rest.
 */
/** Words a cue must not end on, or it reads as a sentence cut off mid-thought. */
const DANGLING_TAIL =
  /\s+(?:a|an|the|of|to|for|with|and|or|in|on|at|by|from|that|which|who|as|into|about|than|then|is|are|be|its|their|his|her)$/i;

/** Cut a shortened cue without leaving it hanging on a separator or a determiner. */
function tidyCue(text: string): string {
  let out = text.replace(/[\s;,、·]+$/, "").trim();
  let guard = 0;
  while (DANGLING_TAIL.test(out) && guard < 4) {
    out = out.replace(DANGLING_TAIL, "").replace(/[\s;,、·]+$/, "").trim();
    guard += 1;
  }
  return out;
}

/**
 * Grammatical labels that are complete on their own: "structural particle",
 * "polite classifier", "aspect particle". A learner needs the category, not the
 * explanation that follows it.
 */
const CATEGORY_LABEL =
  /^(?:(?:structural|adverbial|aspect|modal|possessive|question|plural|general|polite|verbal|nominal|degree|comparative|exclamatory|directional|resultative|potential|ordinal)\s+(?:particle|classifier|counter|marker|auxiliary|suffix|prefix|adverb))/i;

/**
 * Drop a bracket the 32-character budget cut in half.
 *
 * "be convinced (that sth" cannot be spoken as an instruction and a narrator
 * reads it as a fragment. If an opening bracket has no matching close, the
 * bracket and everything after it go; a bracket that opens the cue loses only
 * the bracket, so "of a contagious disease" survives.
 */
function closeCue(text: string): string {
  let out = text;
  for (;;) {
    const open = out.lastIndexOf("(");
    if (open === -1) break;
    if (out.indexOf(")", open) !== -1) break;
    out = open === 0 ? out.slice(1) : out.slice(0, open).trim();
  }
  return out.trim();
}

function finishCue(text: string): string {
  return tidyCue(closeCue(tidyCue(text)));
}

function cueGloss(gloss: string): string {
  const finished = finishCue(rawCue(gloss));
  return finished.length > 0 ? finished : tidyCue(cleanGloss(gloss));
}

function rawCue(gloss: string): string {
  const cleaned = tidyCue(cleanGloss(gloss));
  const category = cleaned.match(CATEGORY_LABEL);
  if (category) return tidyCue(category[0]);
  // A cue is spoken, not read: 30 characters is about two seconds of speech,
  // which fits the four-second answer window. The old 24-character budget cut
  // 过年 down to "celebrate the Chinese New".
  if (cleaned.length <= 32) return cleaned;
  // "question particle for yes-no questions" -> "question particle": the
  // learner needs the category, not the definition.
  // "adverbial particle: links a modifier to its verb" -> "adverbial particle":
  // the text before the colon is the category label, and it is the only part
  // that survives contact with a four-second clock.
  const label = tidyCue(cleaned.split(":")[0] ?? "");
  if (label.length >= 4 && label.length <= 28) return label;
  const [head] = cleaned.split(/\s+for\s+/);
  if (head && head.trim().length >= 8 && head.trim().length <= 28) return tidyCue(head);
  // Splitting on the comma used to leave the separator behind: 吧 was spoken as
  // "modal particle: suggestion, agreement," — a prompt that trails off.
  const firstClause = tidyCue(cleaned.split(/[;,]/)[0] ?? "");
  if (firstClause.length > 0 && firstClause.length <= 24) return firstClause;
  const short = tidyCue(cleaned.split(/\s+/).slice(0, 4).join(" "));
  return short.length > 0 ? short : cleaned;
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
/**
 * English cues for words whose dictionary gloss is a cross-reference or a note
 * written in Chinese.
 *
 * Stripping the Han characters is enough for most of them, but not for the
 * senses that are only a pointer to another entry: "see 主", "variant of 老伴",
 * "abbr. for 体格检查". What is left after the characters go ("see", "variant
 * of") is not a meaning, so these carry the same sense said as a prompt.
 */
const SPOKEN_CUES: Record<string, string> = {
  吗: "yes-or-no question word",
  得: "how an action is done",
  的话: "if (at the end)",
  正: "in the middle of doing",
  体检: "medical check-up",
  之: "literary possessive particle",
  呀: "surprise particle",
  师父: "master; teacher",
  下功夫: "put in effort",
  得意扬扬: "elated; smug",
  即可: "can then; that will do",
  老伴儿: "old spouse",
  没准儿: "maybe; perhaps",
  啰唆: "long-winded; wordy",
  磨炼: "temper oneself",
  纳闷儿: "puzzled; bewildered",
  入手: "begin with; use as a start",
  取决: "hinge on; depend on",
  人缘儿: "popularity; good relations",
  泰斗: "revered authority; doyen",
  玩意儿: "toy; thing",
  无可厚非: "nothing to blame",
  效仿: "imitate; follow suit",
  星系: "galaxy",
  揠苗助长: "pulling up seedlings to help them grow",
  抑扬顿挫: "cadence; rise and fall of voice",
  一并: "together; all at once",
  做主: "decide; take charge",
  做证: "testify; bear witness",
  起到: "play a role; have an effect",
  大厦: "tall building; edifice",
  生肖: "zodiac animal",
  属相: "animal sign of the year",
  萝卜: "radish",
  喜怒哀乐: "joy, anger, sorrow and delight",
};

function promptSource(word: Word): string {
  return SPOKEN_CUES[word.hanzi] ?? glossOf(word);
}

export function promptGlosses(words: Word[]): Map<string, string> {
  // Two cascades, because shortening a cue can create a collision that the
  // cleaned gloss did not have: 只 ("classifier for certain animals") and 本
  // ("classifier for books, periodicals, files, etc.") are distinct until both
  // cues are cut to "classifier", at which point the learner hears one word and
  // two answers are right.
  const cues = new Map<string, string>();
  for (const word of words) cues.set(word.id, cueGloss(promptSource(word)));
  const cueCounts = new Map<string, number>();
  for (const cue of cues.values()) {
    const key = cue.toLowerCase();
    cueCounts.set(key, (cueCounts.get(key) ?? 0) + 1);
  }

  const cleaned = new Map<string, string>();
  for (const word of words) {
    const cue = cues.get(word.id) ?? "";
    cleaned.set(
      word.id,
      (cueCounts.get(cue.toLowerCase()) ?? 0) > 1 ? cleanGloss(promptSource(word)) : cue,
    );
  }
  const cleanedCounts = new Map<string, number>();
  for (const value of cleaned.values()) {
    const key = value.toLowerCase();
    cleanedCounts.set(key, (cleanedCounts.get(key) ?? 0) + 1);
  }

  const out = new Map<string, string>();
  for (const word of words) {
    const value = cleaned.get(word.id) ?? "";
    out.set(
      word.id,
      (cleanedCounts.get(value.toLowerCase()) ?? 0) > 1
        ? withoutHan(promptSource(word).replace(/^to\s+/i, "").trim())
        : value,
    );
  }
  return out;
}

/**
 * Characters that cannot begin an utterance: grammatical particles, and the
 * measure words that only ever attach to a numeral. A chunk starting with one
 * of these is not a phrase, so it is not a step in a build-up. This applies to
 * the word-boundary fallback only — a chunk that begins after a comma is a
 * phrase by construction, even if it opens with 只 ("only") or 本 ("this").
 */
/** Characters that attach a position to a noun: 桌子上, 房间里, 前面. */
const LOCALIZER = /^[上下里外前后中边面左右旁]$/;

/** Numerals and question words that turn the next token into a measure word. */
const QUANTITY = /^(?:[0-9零〇一二两三四五六七八九十百千万半几多]|多少)$/;

/** A determiner immediately before the cut, e.g. 这|周, 那|天, 每|次. */
const DETACHED_DETERMINER = /^[这那哪每各几第][^，。！？、；：\s]/;

/** Degree and question adverbs that can open a predicate. */
const PREDICATE_OPENER = /^(?:很|真|太|非常|最|更|比较|挺|特别|有点儿|多|怎么|怎么样|多少|几)/;

const BOUND_START = /^[们的了吗呢吧啊呀个儿地得着过口张件条辆台杯碗双遍岁块元角秒号些层]/;

/**
 * Rebuild a sentence backwards: the last chunk is taught first, then extended
 * leftwards. Pimsleur's backwards build-up targets prosody and final particles,
 * which is where learners most often lose the tone contour.
 *
 * Cuts land on phrase boundaries. The first version divided by character count,
 * so a six-character question was split 你是老 / 师吗: the learner was asked to
 * say "nǐ shì lǎo", a fragment that is not a word. 56 of 175 lessons did that.
 *
 * Cutting only on word boundaries fixed the nonsense syllables but still began
 * 43 lessons on a clitic or a one-character stub: 同学们，你们好！ was built as
 * 好！ → 们，你们好！ → 同学们，你们好！. 们 is a plural suffix, so "men, nǐmen
 * hǎo" is not something anyone says, and a learner copying it learns a wrong
 * grouping. So a comma, question mark or full stop is the preferred cut — that
 * is where a speaker actually breathes — and word boundaries are the fallback
 * for a line with no internal punctuation.
 */
export function backwardChunks(
  sentence: string,
  lexicon: Lexicon,
  verbs: ReadonlySet<string> = new Set(),
  maxChunks = 3,
): string[] {
  const tokens = segment(sentence, lexicon);

  // Start of each phrase: the first word of the line, and the first word after
  // any punctuation.
  const phraseStarts: number[] = [];
  let pendingBreak = true;
  for (const token of tokens) {
    if (token.kind === "other") {
      pendingBreak = true;
      continue;
    }
    if (pendingBreak) phraseStarts.push(token.start);
    pendingBreak = false;
  }

  const wordStarts = tokens
    .filter((token) => token.kind === "word" || token.kind === "char")
    .map((token) => token.start)
    // Nothing that cannot open an utterance is a place to begin one: particles
    // (的 了 吗 们 吧), and the measure words that only ever follow a number
    // (口 只 本 张 件 条…). 你家有几口人？ used to be built as 口人？ → 有几口人？
    // → the whole line, so the learner's first step was "kǒu rén".
    .filter((at) => !BOUND_START.test(sentence.slice(at)))
    // Nor may a cut separate a determiner from what it determines: 这周你上了
    // 几次课？ was built as 周你上了几次课？, so the first step was "zhōu nǐ
    // shàng le jǐ cì kè" — 周 is not a word on its own there, it is the noun
    // inside 这周.
    .filter((at) => !DETACHED_DETERMINER.test(sentence.slice(Math.max(0, at - 1), at + 1)))
    // A verb followed by 的 is the 是…的 construction cut open: 从哪儿来的？
    // was built as 来的？, which cannot stand alone because 的 is doing the
    // work of the question it belongs to.
    .filter((at) => !/^[\u4e00-\u9fff]的/.test(sentence.slice(at)));

  const candidates = phraseStarts.length >= 2 ? phraseStarts : wordStarts;
  if (candidates.length <= 1) return [sentence];

  // A build whose first step is one character (多。 for 书店里的人很多。) is not a
  // build: there is no contour to hold and nothing to extend. Drop cuts that
  // would leave a one-word stub, and only reintroduce them if that leaves no
  // build at all.
  const wordTokens = tokens.filter((token) => token.kind === "word" || token.kind === "char");
  // A base is substantial when it holds two words, or one word of two or more
  // syllables: 怎么样？ is a complete question on its own, while 来？ is not.
  const substantive = (at: number): boolean =>
    wordTokens.filter((token) => token.start >= at).length >= 2 ||
    Array.from(sentence.slice(at).replace(/[^\u4e00-\u9fff]/g, "")).length >= 2;
  const roomy = candidates.filter((at) => at > 0 && substantive(at));

  // A fragment with no predicate is not a phrase anyone says: 你看这个电影了吗？
  // was built as 电影了吗？ → the whole line, and 书在桌子上吗？ as 上吗？, so the
  // learner's first step left the verb behind. When an option exists that keeps
  // a verb in the remaining chunk, take it. Sentences with no verb at all (a
  // counting line, a list) fall through to the plain candidates.
  // A base may also open on a degree or question adverb: 今天天气很好 builds as
  // 很好, 这个商场真大 as 真大. Those are closed classes, unlike adjectives,
  // which cannot be told apart from nouns without part-of-speech data.
  const atWord = (start: number) => wordTokens.find((candidate) => candidate.start === start);
  const opensPredicate = (at: number): boolean => {
    const token = atWord(at);
    if (!token) return false;
    const text = sentence.slice(token.start, token.end);
    if (LOCALIZER.test(text)) return false;
    // 点 is a verb ("to order") and also the measure word in 几点 ("what time"),
    // 上 is a verb and also the localizer in 桌子上, 电 is a verb ("to be
    // electrocuted") and also the first char of 电影. Only a whole-token verb
    // counts, and never one acting as a measure word after a quantity.
    const before = wordTokens[wordTokens.indexOf(token) - 1];
    const afterQuantity = before ? QUANTITY.test(sentence.slice(before.start, before.end)) : false;
    if (afterQuantity) return false;
    return verbs.has(text) || PREDICATE_OPENER.test(text);
  };
  const predicated = roomy.filter(opensPredicate);
  // Three acceptable bases, in order: the final clause beginning at a verb
  // (看电影了吗？), a clause that begins after punctuation (对不起！), and — when
  // neither exists — no build at all. A cut that leaves the verb behind is not
  // an option: 你看这个电影了吗？ was built as 电影了吗？ and the learner rehearsed
  // a fragment that cannot stand alone.
  const pool =
    predicated.length >= 2
      ? [predicated[0] as number, predicated[predicated.length - 1] as number]
      : predicated.length === 1
        ? predicated
        : phraseStarts.length >= 2
          ? phraseStarts.filter((at) => at > 0)
          : [];
  if (pool.length === 0) return [sentence];

  // Build leftwards from the final clause: the last cut is the base, and an
  // earlier one is the middle step. Taking the last `maxChunks - 1` keeps the
  // base short even when a line has five comma-separated phrases.
  const cuts = new Set<number>();
  const ascending = [...pool].sort((a, b) => a - b).filter((at) => at > 0);
  for (const at of ascending.slice(-(maxChunks - 1))) cuts.add(at);

  const chunks = [...cuts]
    .sort((a, b) => b - a)
    .map((at) => sentence.slice(at).trim())
    .filter((chunk) => chunk.length > 0);
  chunks.push(sentence);
  // Suffixes are built leftwards, so the shortest must come first.
  return chunks.sort((a, b) => a.length - b.length);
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
  const reviewSentence =
    sources.openingLine ??
    firstExample(sources.reviewGrammar, earlierWords, unit);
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
  const earWords = pickEvenly(toneAskingWords(words), Math.min(4, words.length));
  // A unit of nothing but multi-syllable mixed-tone words has no honest
  // "which tone did you hear?" question (hsk2-u014 is the one), so the section
  // is skipped rather than opened with a promise it cannot keep.
  if (earWords.length > 0) {
  t.begin("ear");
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
      prompt: "Now say it. Match the pitch shape.",
      durationMs: 3000,
    });
  }
  }

  // ---- Mouth: backward build-up ------------------------------------------
  t.begin("mouth");
  const buildSentence = chooseSentence(grammar, metWords, sources.dialogue);
  const lexicon = buildLexicon(
    (sources.syllabusWords ?? metWords).map((word) => ({
      hanzi: word.hanzi,
      frequency: word.frequency,
    })),
  );
  const verbWords = new Set(
    (sources.syllabusWords ?? metWords)
      .filter((word) => word.meanings.some((meaning) => /^to\s+/i.test(meaning)))
      .map((word) => word.hanzi),
  );
  const chunks = buildSentence ? backwardChunks(buildSentence.zh, lexicon, verbWords) : [];
  // Only claim a build-up when there is more than one step. A short line is one
  // chunk, and telling the learner "we build it from the end" and then playing
  // the whole line makes them think they missed a step.
  const mouthIntro =
    chunks.length > 1
      ? "Now your mouth. We build the sentence from the end, the way you actually produce it under pressure."
      : "Now your mouth. One line, then you say it back.";
  t.add({
    kind: "narrate",
    speak: { text: mouthIntro, lang: "en" },
    durationMs: Math.max(4000, Math.round(mouthIntro.length * 55)),
  });

  if (buildSentence) {
    chunks.forEach((chunk, index) => {
      // Each chunk is a suffix of the whole line, so it is its own display: the
      // assembled text is the chunk, not a concatenation of the pieces.
      t.add({
        kind: index === 0 ? "model" : "chunk",
        speaker: "tutor",
        speak: { text: chunk, lang: "zh", rate: 0.78 },
        display: {
          kind: "sentence",
          hanzi: chunk,
          pinyin: undefined,
          // The English belongs to the whole line, so it goes on the last
          // chunk: putting "I am a student" beside 学生 alone is a mistranslation.
          gloss: index === chunks.length - 1 ? buildSentence.en ?? undefined : undefined,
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
    // One prompt for every contour was wrong: 学生 (2 + light) was introduced
    // with "including the drop", and 什么 has no drop either. Name the shape the
    // learner is actually being asked to copy.
    const shapeHint = (() => {
      const tones = sandhi.filter((tone) => tone !== 0);
      const neutral = sandhi.some((tone) => tone === 0);
      const names: string[] = [];
      for (const tone of tones) {
        names.push(
          tone === 1 ? "level" : tone === 2 ? "rising" : tone === 3 ? "dipping" : "falling",
        );
      }
      const described = names.length > 0 ? names.join(" then ") : "flat";
      return neutral
        ? `Copy the shape: ${described}, then a light final syllable.`
        : `Copy the shape: ${described}.`;
    })();
    t.add({
      kind: "contrast",
      speaker: "tutor",
      speak: { text: word.hanzi, lang: "zh", rate: 0.7 },
      display: {
        kind: "word",
        hanzi: word.hanzi,
        pinyin: word.pinyin,
        gloss: glossOf(word),
        // 不客气 is 2-4-0, not a pair, and tonePairKey keeps only the first and
        // last tone — so it labelled both 不客气 and 没关系 "tone pair 2-0".
        hint:
          tones.length === 2
            ? `tone pair ${tones.join("-")}`
            : `tones ${tones.join("-")}`,
      },
      toneTemplate: TONE_TEMPLATES[primaryTone(word.pinyin)],
      audioKey: word.audioKey,
      prompt: changed
        ? `Note: written ${tones.join("-")}, spoken ${sandhi.join("-")} — a third tone before another becomes second tone. ${shapeHint}`
        : shapeHint,
    });
    t.wait(3200);
  }

  // ---- Chunks: vocabulary with expanding recall --------------------------
  t.begin("chunk");
  const budget = TEACH_BUDGET[band] ?? 20;
  // The lesson's own sentences are the context a word is taught in, so they set
  // the order — but only the sentences it will actually speak: the mouth line,
  // the shadowing lines, the dialogue the exchange is built from. Every grammar
  // example in the unit is not the same thing; 的 appears in an example this
  // unit never reads aloud, which is how it became the first word taught.
  // Shadowing is repetition of somebody else's speech, so the meaning matters
  // less than in the build — but shadowing Chinese you cannot parse teaches
  // rhythm and nothing else. The syllabus leaves `en` empty on most examples,
  // so translated lines (examples, then the authored dialogue) are taken first;
  // untranslated ones fill the remaining slots.
  const shadowOk = (zh: string | null | undefined): boolean =>
    Boolean(zh) &&
    isSpeakableExample(zh as string) &&
    Array.from(zh as string).length >= 4 &&
    usesOnlyMetVocabulary(zh as string, metWords);
  const shadowPool: { zh: string; en: string | null }[] = [];
  const seenShadow = new Set<string>();
  const addShadow = (zh: string | null | undefined, en: string | null | undefined) => {
    if (!zh || seenShadow.has(zh) || !shadowOk(zh)) return;
    seenShadow.add(zh);
    shadowPool.push({ zh, en: en ?? null });
  };
  for (const point of grammar) {
    for (const example of point.examples) if (example.en?.trim()) addShadow(example.zh, example.en);
  }
  for (const turn of sources.dialogue?.turns ?? []) if (turn.en?.trim()) addShadow(turn.hanzi, turn.en);
  for (const point of grammar) {
    for (const example of point.examples) addShadow(example.zh, example.en);
  }
  const shadowSentences = shadowPool.slice(0, 4);
  const lessonSentences = [
    buildSentence?.zh,
    ...shadowSentences.map((example) => example.zh),
    ...(sources.dialogue?.turns.map((turn) => turn.hanzi) ?? []),
  ].filter((sentence): sentence is string => Boolean(sentence));
  const ordered = pickTeachOrder(words, lessonSentences, unit.canDo ?? []);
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
      // The close used to say "N words, M grammar patterns. These now go into
      // your review queue", which is true of the words and false of the
      // grammar: the review deck is words only, and the grammar points are
      // read on the unit page, not scheduled for recall. Saying both now go
      // into the queue invites a learner to wait for grammar cards that never
      // arrive.
      // Same fact, five endings. The exact paragraph used to be identical in
      // all 175 lessons: "That is unit 7. 9 words are now in your review
      // queue..." as the last thing every day. Rotating it by unit keeps the
      // numbers honest while stopping the close from sounding like a template
      // the learner has already heard a hundred times.
      text: closeLine(unit, words.length, grammar.length),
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
  // 一 and 不 change tone with what follows (yī/yí/yì, bù/bú). Asking "which
  // tone did you hear" about a clip of 一 teaches "one is first tone", then the
  // learner meets 一个 (yí ge) and 一天 (yì tiān) and has to unlearn it. The
  // isolated recording is not wrong; the question is.
  const shifts = (word: Word): boolean => word.hanzi === "一" || word.hanzi === "不";

  const askable = (word: Word): boolean => {
    if (shifts(word)) return false;
    const tones = toneSequence(word.pinyin);
    if (tones.length === 0) return false;
    // A neutral syllable is a second pitch inside the same word: 谢谢 is a
    // fourth tone then a light one, 爸爸 likewise. Dropping the neutral before
    // comparing made those look like single-tone words, so the lesson asked
    // "which tone did you hear?" about a word that plainly has two.
    if (tones.some((tone) => tone === 0)) return false;
    if (!tones.every((tone) => tone === tones[0])) return false;
    const spoken = applyToneSandhi(tones);
    return spoken.length === tones.length && spoken.every((tone, index) => tone === tones[index]);
  };

  const same = words.filter(askable);
  if (same.length > 0) return same;

  // One syllable has one tone and cannot undergo sandhi, so it is always
  // honest to ask about. This is the fallback for a unit of nothing but
  // multi-syllable mixed-tone words.
  return words
    .filter((word) => !shifts(word))
    .filter((word) => {
      const tones = toneSequence(word.pinyin);
      return tones.length === 1 && tones[0] !== 0;
    });
}

function pickCoreWords(words: Word[], count: number): Word[] {
  // Prefer words whose gloss is short enough to prompt in English.
  const usable = words.filter((w) => glossOf(w).length > 0 && cleanGloss(glossOf(w)).length <= 28);
  return pickEvenly(usable.length >= count ? usable : words, Math.min(count, words.length));
}

/**
 * Teaching order.
 *
 * Frequency order is right for a dictionary and wrong for a lesson: 的 is the
 * most frequent character in Chinese, so Unit 1 used to open by asking a
 * complete beginner to say "possessive particle". Meanwhile 你好 — the word the
 * unit's own can-do statement promises ("说你好、再见") — arrived seven minutes
 * in.
 *
 * So: words the unit's can-do statement names come first, then words the lesson
 * actually uses, in the order it uses them, then the rest by frequency. A word
 * with no context in this lesson lands last, which is where 的 belongs in a
 * unit that never puts it in a sentence.
 */
function pickTeachOrder(words: Word[], sentences: string[] = [], canDo: string[] = []): Word[] {
  // Only phrases count. A single character matches inside longer strings by
  // coincidence: "说出自己的名字" contains 的, which is how the possessive
  // particle still came first in Unit 1.
  const namedInCanDo = (word: Word): boolean =>
    Array.from(word.hanzi).length >= 2 && canDo.some((line) => line.includes(word.hanzi));
  const firstUse = new Map<string, number>();
  sentences.forEach((sentence, index) => {
    for (const word of words) {
      if (!firstUse.has(word.id) && sentence.includes(word.hanzi)) firstUse.set(word.id, index);
    }
  });

  const tier = (word: Word): number => {
    if (namedInCanDo(word)) return 0;
    return firstUse.has(word.id) ? 1 : 2;
  };

  return [...words].sort((a, b) => {
    const ta = tier(a);
    const tb = tier(b);
    if (ta !== tb) return ta - tb;
    if (ta === 1) {
      const ua = firstUse.get(a.id) ?? 0;
      const ub = firstUse.get(b.id) ?? 0;
      if (ua !== ub) return ua - ub;
    }
    const fa = a.frequency ?? Number.MAX_SAFE_INTEGER;
    const fb = b.frequency ?? Number.MAX_SAFE_INTEGER;
    if (fa !== fb) return fa - fb;
    return a.hanzi.length - b.hanzi.length;
  });
}

/**
 * Three words to practise the join between syllables.
 *
 * This used to take evenly spaced multi-syllable words, which in the numbers unit
 * gave 出租车 (1-1-1), 飞机 (1-1) and 下班 (4-1): two of the three were the same
 * level-to-level join, under a heading that says tone mistakes happen at the
 * join. The drill now spends its slots on distinct contours, and prefers a word
 * whose two syllables are *different* tones — that is the join it is teaching.
 */
function pickTonePairs(words: Word[], count: number): Word[] {
  const pairs = words.filter((w) => w.tones.length >= 2);
  const pool = pairs.length > 0 ? pairs : words;
  // Dedupe on the whole contour, and take two-syllable words first: this block
  // is called "tone pairs", and 不客气 is three tones, not a pair.
  const signature = (word: Word): string => word.tones.join("-");
  const pairsOnly = pool.filter((word) => word.tones.length === 2);
  const contrasting = pairsOnly.filter((word) => word.tones[0] !== word.tones[1]);
  const chosen: Word[] = [];
  const seen = new Set<string>();
  for (const word of [...contrasting, ...pairsOnly, ...pool]) {
    if (chosen.length >= count) break;
    const key = signature(word);
    if (seen.has(key)) continue;
    seen.add(key);
    chosen.push(word);
  }
  return chosen;
}

function chooseSentence(
  grammar: GrammarPoint[],
  metWords: Word[] = [],
  dialogue: DialogueInput | null | undefined = null,
): { zh: string; en: string | null } | null {
  const usable = (zh: string): boolean =>
    Boolean(zh) &&
    Array.from(zh).length >= 4 &&
    isSpeakableExample(zh) &&
    usesOnlyMetVocabulary(zh, metWords);

  // The authored dialogue is written for this unit's situation and always has a
  // translation, so its first usable line is the best model to build. The
  // syllabus examples are a fallback: they are translated unevenly, and taking
  // a translated one regardless of topic made the numbers unit build
  // 你叫什么名字？ — the line Unit 1 had already taught.
  if (dialogue) {
    const turn = dialogue.turns.find(
      (candidate) => usable(candidate.hanzi) && Boolean(candidate.en?.trim()),
    );
    if (turn) return { zh: turn.hanzi, en: turn.en };
  }

  // 118 of 175 lessons used to build a sentence and then announce "that is the
  // whole line": the syllabus leaves `en` empty on most of its examples, so the
  // learner rehearsed something with no meaning. A translated example is
  // preferred; an untranslated one is the last resort.
  for (const point of grammar) {
    const example = point.examples.find((e) => usable(e.zh) && Boolean(e.en?.trim()));
    if (example) return { zh: example.zh, en: example.en ?? null };
  }

  if (dialogue) {
    const turn = dialogue.turns.find((candidate) => usable(candidate.hanzi));
    if (turn) return { zh: turn.hanzi, en: turn.en };
  }

  for (const point of grammar) {
    const example = point.examples.find((e) => usable(e.zh));
    if (example) return { zh: example.zh, en: example.en ?? null };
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

export function openingCandidates(
  grammar: GrammarPoint[] | undefined,
  metWords: Word[],
): { zh: string; en: string | null }[] {
  if (!grammar) return [];
  const usable: { zh: string; en: string | null }[] = [];
  const seen = new Set<string>();
  for (const point of grammar) {
    for (const example of point.examples) {
      if (!example.zh || seen.has(example.zh)) continue;
      if (!isSpeakableExample(example.zh) || !usesOnlyMetVocabulary(example.zh, metWords)) continue;
      seen.add(example.zh);
      usable.push({ zh: example.zh, en: example.en ?? null });
    }
  }
  const translated = usable.filter((entry) => entry.en?.trim());
  return translated.length > 0 ? translated : usable;
}

/**
 * Which line the lesson opens with.
 *
 * The opening review used to take the first usable example of the newest
 * grammar point, which is stable for a whole stretch of units: 现在十点半。
 * opened Units 5 through 20 in a row. A learner who hears the same "line you
 * have heard before" twenty times is not reviewing, they are hearing a stuck
 * record.
 *
 * The pick now rotates by unit, deterministically, and skips whatever the
 * previous unit opened with: rotating alone still collided across a band
 * boundary, because the candidate pools differ in length, so the same line
 * could land on the same offset twice.
 */
export function chooseOpening(
  grammar: GrammarPoint[] | undefined,
  metWords: Word[],
  unit?: Unit,
  avoid?: string | null,
): { zh: string; en: string | null } | null {
  const pool = openingCandidates(grammar, metWords);
  if (pool.length === 0) return null;
  const seed = unit ? unit.band * 100 + unit.index : 0;
  const start = ((seed % pool.length) + pool.length) % pool.length;
  const rotated = [...pool.slice(start), ...pool.slice(0, start)];
  return rotated.find((entry) => entry.zh !== avoid) ?? pool[0] ?? null;
}

function firstExample(
  grammar: GrammarPoint[] | undefined,
  metWords: Word[],
  unit?: Unit,
): { zh: string; en: string | null } | null {
  return chooseOpening(grammar, metWords, unit);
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
