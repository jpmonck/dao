/**
 * A tutor session, composed without a language model.
 *
 * The product promise is a live tutor: someone who greets you in their own
 * voice, asks you something you can actually answer, notices the specific thing
 * you got wrong, and ends with a next step. None of that requires a generative
 * model — it requires knowing the unit, the learner's history, and the tutor's
 * method. All three are data we already have.
 *
 * Everything here is pure and deterministic: the same tutor, unit, memory and
 * seed always produce the same session, which is what makes it reviewable.
 */

import type { GrammarPoint, Unit, Word } from "@/content/schema";
import type { Dialogue } from "@/lib/content/dialogues";
import { acceptsFor, namePrefix } from "@/lib/dialogue/accept";
import type { LearnerMemory, Tone } from "@/lib/tutors/memory";
import { summaryForTutor, weakestTones } from "@/lib/tutors/memory";
import type { Tutor } from "@/lib/tutors/roster";

export type TurnKind = "greet" | "elicit" | "roleplay" | "transform" | "recap" | "close";

export interface SessionAnswer {
  hanzi: string;
  pinyin: string;
  pinyinNumeric: string;
  en: string;
  tones: Tone[];
}

export interface SessionTurn {
  id: string;
  kind: TurnKind;
  /** The tutor's line, in the tutor's own voice and language mix. */
  prompt: string;
  /** What the tutor actually says in Mandarin, if anything, for TTS. */
  speakZh: string | null;
  /** English version of the prompt, always present for accessibility. */
  promptEn: string;
  /** The expected answer, or null for turns that only need acknowledgement. */
  answer: SessionAnswer | null;
  /** Additional forms that count as correct (pinyin, toneless pinyin). */
  accept: string[];
  /**
   * A name question: the learner may answer "我叫…" or "我姓…" with their own
   * name, so anything that starts with this prefix and adds a name is correct.
   * Set only on role-play turns built from a dialogue line that opens that way.
   */
  acceptPrefix?: string | null;
  /** A yes/no prompt: bare 是/不是 (Hanzi or pinyin) count as an answer. */
  acceptYesNo?: boolean;
  /** Scaffolding, ordered least to most explicit; shown on request. */
  hints: string[];
  /** What the tutor says after a wrong answer, in this tutor's style. */
  correction: string | null;
  /** What the tutor says after a right answer. */
  praise: string | null;
}

export interface TutorSession {
  tutorId: string;
  unitId: string;
  /** The tutor's opening brief, before the first turn. */
  opening: string;
  /** What this session is actually training. */
  focus: string;
  turns: SessionTurn[];
  /** The tutor's closing line, written once at build time. */
  closing: string;
  /** Words this session will ask about, for the session report. */
  targets: string[];
}

export interface BuildSessionInput {
  tutor: Tutor;
  unit: Unit;
  words: Word[];
  grammar: GrammarPoint[];
  dialogue: Dialogue | null;
  memory: LearnerMemory;
  /** Total turns to aim for, 6 to 12. Clamped. */
  length?: number;
  seed?: number;
}

export type Verdict = "correct" | "close" | "wrong";

export interface GradedResponse {
  verdict: Verdict;
  correct: boolean;
  /** Which tone was wrong, when the syllables were right. */
  toneNote: string | null;
  /** Feedback in the tutor's voice. */
  feedback: string;
}

// --- deterministic randomness -------------------------------------------------

function hashSeed(text: string): number {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function rng(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const pick = Math.floor(random() * (index + 1));
    [copy[index], copy[pick]] = [copy[pick] as T, copy[index] as T];
  }
  return copy;
}

// --- normalisation ------------------------------------------------------------

const HANZI = /[\u3400-\u9fff]/;

/** Strip punctuation, spacing, and case so answers compare on content only. */
export function normalizeAnswer(value: string): string {
  return value
    .toLowerCase()
    .replace(/[，。！？、；：""''（）《》〈〉…—\-\s!?.,;:'"()]/g, "")
    .trim();
}

const TONE_MARKS: Record<string, { base: string; tone: Tone }> = {
  ā: { base: "a", tone: 1 },
  á: { base: "a", tone: 2 },
  ǎ: { base: "a", tone: 3 },
  à: { base: "a", tone: 4 },
  ē: { base: "e", tone: 1 },
  é: { base: "e", tone: 2 },
  ě: { base: "e", tone: 3 },
  è: { base: "e", tone: 4 },
  ī: { base: "i", tone: 1 },
  í: { base: "i", tone: 2 },
  ǐ: { base: "i", tone: 3 },
  ì: { base: "i", tone: 4 },
  ō: { base: "o", tone: 1 },
  ó: { base: "o", tone: 2 },
  ǒ: { base: "o", tone: 3 },
  ò: { base: "o", tone: 4 },
  ū: { base: "u", tone: 1 },
  ú: { base: "u", tone: 2 },
  ǔ: { base: "u", tone: 3 },
  ù: { base: "u", tone: 4 },
  ǖ: { base: "ü", tone: 1 },
  ǘ: { base: "ü", tone: 2 },
  ǚ: { base: "ü", tone: 3 },
  ǜ: { base: "ü", tone: 4 },
  ü: { base: "ü", tone: 0 },
};

export interface ParsedPinyin {
  /** Syllables without tone marks or digits. */
  plain: string;
  /** One tone per syllable; 0 means neutral. */
  tones: Tone[];
}

/**
 * Read pinyin in either convention: tone marks (`nǐ hǎo`) or trailing numbers
 * (`ni3 hao3`). Both are common, and a learner should not be marked wrong for
 * picking the other one.
 */
export function parsePinyin(value: string): ParsedPinyin | null {
  const cleaned = value
    .toLowerCase()
    .replace(/[0-9]/g, (digit) => ` ${digit} `)
    .replace(/[，。！？、；：""''（）!?.,;:'"()]/g, " ")
    .trim();
  if (!cleaned) return null;

  // Numeric form: syllable immediately followed by a tone digit.
  if (/[a-zü]\s*[0-5]/.test(value)) {
    const syllables: string[] = [];
    const tones: Tone[] = [];
    const tokens = value.toLowerCase().match(/[a-zü]+|[0-5]/g) ?? [];
    for (let index = 0; index < tokens.length; index += 1) {
      const token = tokens[index] as string;
      if (/^[0-5]$/.test(token)) {
        const tone = Number(token);
        if (syllables.length === 0 || !isTone(tone)) return null;
        tones[tones.length - 1] = tone;
        continue;
      }
      syllables.push(token);
      tones.push(0);
    }
    if (syllables.length === 0 || tones.length !== syllables.length) return null;
    return { plain: syllables.join(""), tones };
  }

  const syllables: string[] = [];
  const tones: Tone[] = [];
  let current = "";
  let currentTone: Tone = 0;
  let sawSpace = true;

  for (const char of cleaned) {
    const marked = TONE_MARKS[char];
    if (marked) {
      current += marked.base;
      currentTone = marked.tone;
      sawSpace = false;
      continue;
    }
    if (/[a-z]/.test(char)) {
      current += char;
      sawSpace = false;
      continue;
    }
    if (/\s/.test(char)) {
      if (current) {
        syllables.push(current);
        tones.push(currentTone);
        current = "";
        currentTone = 0;
      }
      sawSpace = true;
      continue;
    }
    return null;
  }
  if (current) {
    syllables.push(current);
    tones.push(currentTone);
  } else if (!sawSpace) {
    return null;
  }
  if (syllables.length === 0) return null;
  return { plain: syllables.join(""), tones };
}

function isTone(value: number): value is Tone {
  return value === 0 || value === 1 || value === 2 || value === 3 || value === 4;
}

const TONE_LABEL: Record<Tone, string> = {
  0: "neutral",
  1: "first",
  2: "second",
  3: "third",
  4: "fourth",
};

function toneLabel(tone: Tone): string {
  return `${TONE_LABEL[tone]} tone`;
}

// --- grading ------------------------------------------------------------------

function tonesEqual(left: readonly number[], right: readonly number[]): boolean {
  return left.length === right.length && left.every((tone, index) => tone === right[index]);
}

/**
 * Grade a spoken or typed answer.
 *
 * The distinction that matters pedagogically is `close`: the learner produced
 * the right syllables with the wrong tone. That is a different problem from not
 * knowing the word, and it gets different feedback.
 */
/** Bare answers to a yes/no prompt, in the two scripts a learner may type. */
const YES_NO_HANZI = new Set(["是", "不是", "对", "不对", "好", "好的", "行"]);
const YES_NO_PINYIN = new Set([
  "shi",
  "bushi",
  "dui",
  "budui",
  "hao",
  "haode",
  "xing",
  "bu",
  "meiyou",
  "mei",
]);

/** Plain pinyin of the only two name-slot prefixes, for typed pinyin answers. */
const NAME_PREFIX_PINYIN: Record<string, string> = { 我叫: "wojiao", 我姓: "woxing" };

export function gradeResponse(turn: SessionTurn, response: string): GradedResponse {
  const raw = typeof response === "string" ? response.trim() : "";
  if (!turn.answer) {
    // Acknowledgement turns accept anything that is not empty.
    return {
      verdict: raw ? "correct" : "wrong",
      correct: Boolean(raw),
      toneNote: null,
      feedback: raw ? "收到。我们继续。" : "我在等你开口。",
    };
  }

  if (!raw) {
    return {
      verdict: "wrong",
      correct: false,
      toneNote: null,
      feedback: turn.correction ?? `The answer is ${turn.answer.hanzi}.`,
    };
  }

  const normalized = normalizeAnswer(raw);
  const accepted = turn.accept.map(normalizeAnswer);
  if (accepted.includes(normalized)) {
    return {
      verdict: "correct",
      correct: true,
      toneNote: null,
      feedback: turn.praise ?? "对了。",
    };
  }

  const correct = (): GradedResponse => ({
    verdict: "correct",
    correct: true,
    toneNote: null,
    feedback: turn.praise ?? "对了。",
  });

  // A name question accepts any name in its slot. Marking "我叫大卫" wrong
  // against the authored 我叫小明 taught a learner that their own name was a
  // mistake. The speaking loop has always treated the slot this way.
  const nameSlot = turn.acceptPrefix ? normalizeAnswer(turn.acceptPrefix) : "";
  if (nameSlot) {
    if (HANZI.test(raw)) {
      if (normalized.startsWith(nameSlot) && normalized.length > nameSlot.length) {
        return correct();
      }
    } else {
      const heard = parsePinyin(raw);
      const prefixPlain = NAME_PREFIX_PINYIN[turn.acceptPrefix ?? ""];
      if (
        heard &&
        prefixPlain &&
        heard.plain.startsWith(prefixPlain) &&
        heard.plain.length > prefixPlain.length
      ) {
        return correct();
      }
    }
  }

  // "Are you a student?" has the answer "Yes" or "No"; the learner does not
  // have to recite the whole authored line to be understood.
  if (turn.acceptYesNo) {
    if (HANZI.test(raw)) {
      if (YES_NO_HANZI.has(normalized)) return correct();
    } else {
      const heard = parsePinyin(raw);
      if (heard && YES_NO_PINYIN.has(heard.plain)) return correct();
    }
  }

  // Hanzi that is a real attempt but not the target: wrong word, not wrong tone.
  if (HANZI.test(raw)) {
    return {
      verdict: "wrong",
      correct: false,
      toneNote: null,
      feedback: turn.correction ?? `Not ${raw}. The word is ${turn.answer.hanzi}.`,
    };
  }

  const heard = parsePinyin(raw);
  const expected = parsePinyin(turn.answer.pinyin) ?? parsePinyin(turn.answer.pinyinNumeric);
  if (!heard || !expected) {
    return {
      verdict: "wrong",
      correct: false,
      toneNote: null,
      feedback: turn.correction ?? `The answer is ${turn.answer.hanzi} (${turn.answer.pinyin}).`,
    };
  }

  if (heard.plain === expected.plain) {
    if (tonesEqual(heard.tones, expected.tones)) {
      return {
        verdict: "correct",
        correct: true,
        toneNote: null,
        feedback: turn.praise ?? "对了。",
      };
    }

    const wrongIndex = heard.tones.findIndex((tone, index) => tone !== expected.tones[index]);
    const index = wrongIndex === -1 ? 0 : wrongIndex;
    const wanted = expected.tones[index] ?? 0;
    const produced = heard.tones[index] ?? 0;
    const note = `Syllables are right; the ${index === 0 ? "first" : `number ${index + 1}`} syllable should be ${toneLabel(
      wanted,
    )}, not ${toneLabel(produced)}.`;
    return {
      verdict: "close",
      correct: false,
      toneNote: note,
      feedback: `${note} ${turn.answer.hanzi} — ${turn.answer.pinyin}.`,
    };
  }

  return {
    verdict: "wrong",
    correct: false,
    toneNote: null,
    feedback: turn.correction ?? `The answer is ${turn.answer.hanzi} (${turn.answer.pinyin}).`,
  };
}

// --- session composition -------------------------------------------------------

function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(value, low), high);
}

function answerFor(word: Word): SessionAnswer {
  return {
    hanzi: word.hanzi,
    pinyin: word.pinyin,
    pinyinNumeric: word.pinyinNumeric,
    en: word.meanings[0] ?? "",
    tones: word.tones.filter(isTone),
  };
}

function acceptFor(word: Word): string[] {
  const forms = [word.hanzi, word.pinyin, word.pinyinNumeric, word.pinyin.replace(/\s+/g, "")];
  return [...new Set(forms.filter(Boolean))];
}

/** Pinyin with tone marks removed, for a gentle first hint. */
function toneless(pinyin: string): string {
  let out = "";
  for (const char of pinyin.toLowerCase()) {
    out += TONE_MARKS[char]?.base ?? char;
  }
  return out;
}

function hintsFor(word: Word, scaffolding: Tutor["scaffolding"]): string[] {
  if (scaffolding === "low") return [`It starts with ${word.hanzi.slice(0, 1)}.`];
  const first = `It starts with ${word.hanzi.slice(0, 1)} and has ${word.hanzi.length} character${
    word.hanzi.length === 1 ? "" : "s"
  }.`;
  const second = `${word.pinyin.replace(/[\u4e00-\u9fff]/g, "")} — ${toneless(word.pinyin)} with ${
    word.tones.length
  } syllable${word.tones.length === 1 ? "" : "s"}.`;
  return scaffolding === "high" ? [first, second] : [second];
}

function praiseFor(tutor: Tutor, word: Word, random: () => number): string {
  const options =
    tutor.band.min >= 5
      ? [`准确。${word.hanzi} 用得对。`, "对，而且发音站得住。", "好。这个说法可以直接用。"]
      : [`对了。${word.hanzi}。`, "很好。", `对，${word.hanzi}。`];
  return options[Math.floor(random() * options.length)] as string;
}

function correctionFor(tutor: Tutor, word: Word): string {
  if (tutor.correctionStyle === "inline") {
    return `不是。是 ${word.hanzi}，${word.pinyin}。再说一次。`;
  }
  if (tutor.correctionStyle === "delayed") {
    return `记下来：${word.hanzi}，${word.pinyin}。最后一起看。`;
  }
  return `换个说法试试。`;
}

function promptFor(tutor: Tutor, word: Word, random: () => number): { prompt: string; promptEn: string } {
  const gloss = word.meanings[0] ?? "this word";
  const english = Math.round(tutor.englishRatio * 100);
  if (english >= 45) {
    return {
      prompt: `“${gloss}” 用中文怎么说？`,
      promptEn: `How do you say “${gloss}” in Mandarin?`,
    };
  }
  if (english >= 20) {
    const options = [
      `“${gloss}”。中文？`,
      `中文里 “${gloss}” 是什么？`,
      `我们学过 “${gloss}”。说中文。`,
    ];
    return {
      prompt: options[Math.floor(random() * options.length)] as string,
      promptEn: `What is “${gloss}” in Mandarin?`,
    };
  }
  const options = [`“${gloss}”。`, `下一个：“${gloss}”。`, `这个：“${gloss}”。`];
  return {
    prompt: options[Math.floor(random() * options.length)] as string,
    promptEn: `Say “${gloss}” in Mandarin.`,
  };
}

/**
 * Choose target words: the learner's own weak words first when they belong to
 * this unit, then the unit's new words in syllabus order.
 */
function chooseTargets(words: readonly Word[], memory: LearnerMemory, count: number): Word[] {
  if (words.length === 0) return [];
  const misses = new Map(memory.weakWords.map((entry) => [entry.hanzi, entry.misses] as const));
  const ordered = [...words].sort((left, right) => {
    const leftMisses = misses.get(left.hanzi) ?? 0;
    const rightMisses = misses.get(right.hanzi) ?? 0;
    if (leftMisses !== rightMisses) return rightMisses - leftMisses;
    return left.id.localeCompare(right.id);
  });
  return ordered.slice(0, count);
}

/** Build one deterministic session for a tutor and unit. */
export function buildTutorSession(input: BuildSessionInput): TutorSession {
  const { tutor, unit, words, grammar, dialogue, memory } = input;
  const length = clamp(Math.round(input.length ?? 8), 4, 14);
  const random = rng(hashSeed(`${unit.id}:${tutor.id}:${input.seed ?? 0}`));

  const turns: SessionTurn[] = [];
  const targets = chooseTargets(words, memory, Math.max(2, Math.ceil(length / 2)));

  // Elicitation: one word at a time, with the tutor's own prompting style.
  for (const word of targets) {
    const answer = answerFor(word);
    const { prompt, promptEn } = promptFor(tutor, word, random);
    turns.push({
      id: `${unit.id}:${tutor.id}:elicit:${word.id}`,
      kind: "elicit",
      prompt,
      speakZh: prompt,
      promptEn,
      answer,
      accept: acceptFor(word),
      hints: hintsFor(word, tutor.scaffolding),
      correction: correctionFor(tutor, word),
      praise: praiseFor(tutor, word, random),
    });
  }

  // Role-play: the tutor takes speaker A, the learner answers as B. Only the
  // learner's lines become turns, which is how a real exchange works.
  if (dialogue && dialogue.turns.length > 1) {
    const learnerLines = dialogue.turns
      .map((turn, index) => ({ turn, index }))
      .filter((entry) => entry.turn.speaker === "B")
      .slice(0, 2);

    for (const { turn, index } of learnerLines) {
      const previous = dialogue.turns[index - 1];
      const parsed = parsePinyin(turn.pinyin);
      const answer: SessionAnswer = {
        hanzi: turn.hanzi,
        pinyin: turn.pinyin,
        pinyinNumeric: turn.pinyin,
        en: turn.en,
        tones: parsed?.tones ?? [],
      };
      turns.push({
        id: `${unit.id}:${tutor.id}:roleplay:${index}`,
        kind: "roleplay",
        prompt: previous ? `${previous.hanzi}` : "我先说。",
        speakZh: previous?.hanzi ?? null,
        promptEn: previous
          ? `“${previous.en}” — how do you answer, in the role of B?`
          : "Your turn as B.",
        answer,
        // Clause prefixes ("是，我是学生") are complete replies, exactly as in
        // the speaking loop. A name question accepts the learner's own name in
        // place of the authored one, and a yes/no question accepts 是 or 不是.
        accept: [
          ...new Set([
            turn.hanzi,
            turn.pinyin,
            turn.pinyin.replace(/\s+/g, ""),
            ...acceptsFor(turn.hanzi),
          ]),
        ],
        acceptPrefix: namePrefix(turn.hanzi),
        acceptYesNo: previous ? /[吗呢]/.test(previous.hanzi) : false,
        hints: [`Meaning: ${turn.en}`, `It begins with ${turn.hanzi.slice(0, 1)}.`],
        correction: `B 会说：${turn.hanzi}。`,
        praise: "对，这样接就自然。",
      });
    }
  }

  // Transformation: reuse an official grammar example as a completion task.
  const withExamples = grammar.filter((point) => point.examples.some((example) => example.en));
  for (const point of withExamples.slice(0, 1)) {
    const example = point.examples.find((candidate) => candidate.en) as { zh: string; en: string };
    turns.push({
      id: `${unit.id}:${tutor.id}:transform:${point.id}`,
      kind: "transform",
      // The title of a grammar point is often a list of twelve pronouns; a
      // beginner cannot read "用「…」说一句" in week one. Ask for the English
      // sentence in Mandarin, which is what the answer actually is.
      prompt: `把 “${example.en}” 用中文说一句。`,
      speakZh: null,
      promptEn: `Say “${example.en}” in Mandarin${point.titleEnglish ? ` — ${point.titleEnglish}` : ""}.`,
      answer: {
        hanzi: example.zh,
        pinyin: "",
        pinyinNumeric: "",
        en: example.en,
        tones: [],
      },
      accept: [example.zh],
      hints: [point.pattern ? `Pattern: ${point.pattern}` : `Look at: ${example.zh}`],
      correction: `参考：${example.zh}`,
      praise: "可以，句子站得住。",
    });
  }

  // The session always opens on the highest-priority word, so the learner
  // starts with something they can definitely answer. Everything after that is
  // shuffled so repeated sessions do not feel scripted.
  const openingTurn = turns.find((turn) => turn.kind === "elicit") ?? null;
  const rest = turns.filter((turn) => turn !== openingTurn);
  const ordered = shuffled(rest, random).slice(0, Math.max(0, length - (openingTurn ? 1 : 0)));
  if (openingTurn) ordered.unshift(openingTurn);

  const weak = weakestTones(memory, 1)[0];
  const focus =
    weak !== undefined && memory.weakTones[weak] > 0
      ? `${toneLabel(weak)} repair on this unit's words`
      : `first production of ${targets.length} new word${targets.length === 1 ? "" : "s"}`;

  return {
    tutorId: tutor.id,
    unitId: unit.id,
    opening: summaryForTutor(memory, tutor.id),
    focus,
    turns: ordered,
    closing:
      tutor.correctionStyle === "delayed"
        ? "今天先到这里。错的地方我记下来了，下次开头先过一遍。"
        : "今天就到这里。把刚才错的那两个词再说三遍。",
    targets: targets.map((word) => word.hanzi),
  };
}

// --- session results ----------------------------------------------------------

export interface SessionResult {
  asked: number;
  correct: number;
  close: number;
  wrong: number;
  /** Accuracy over answered turns, 0 to 1. */
  accuracy: number;
  /** Every syllable-level miss, for the report. */
  toneNotes: string[];
  /** Words the learner missed outright. */
  missedWords: string[];
  /** One sentence a tutor would actually say about this performance. */
  verdict: string;
}

export function summarizeSession(
  session: TutorSession,
  responses: ReadonlyArray<{ turnId: string; response: string }>,
): SessionResult {
  let correct = 0;
  let close = 0;
  let wrong = 0;
  const toneNotes: string[] = [];
  const missedWords: string[] = [];

  for (const entry of responses) {
    const turn = session.turns.find((candidate) => candidate.id === entry.turnId);
    if (!turn) continue;
    const graded = gradeResponse(turn, entry.response);
    if (graded.verdict === "correct") correct += 1;
    else if (graded.verdict === "close") {
      close += 1;
      if (graded.toneNote) toneNotes.push(graded.toneNote);
      if (turn.answer) missedWords.push(turn.answer.hanzi);
    } else {
      wrong += 1;
      if (turn.answer) missedWords.push(turn.answer.hanzi);
    }
  }

  const asked = correct + close + wrong;
  const accuracy = asked === 0 ? 0 : correct / asked;

  let verdict: string;
  if (asked === 0) verdict = "没有回答，所以没有数据。下次先试着说，错了也算一次。";
  else if (accuracy >= 0.9) verdict = "很稳。可以加快速度，或者换更难的说法。";
  else if (accuracy >= 0.7)
    verdict = "基本能用，问题集中在声调上。把错的词单独再说几遍就够。";
  else verdict = "这次偏难。下次我把句子缩短，先保证说对。";

  return {
    asked,
    correct,
    close,
    wrong,
    accuracy,
    toneNotes,
    missedWords: [...new Set(missedWords)],
    verdict,
  };
}
