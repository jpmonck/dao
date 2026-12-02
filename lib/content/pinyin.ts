/**
 * Pinyin utilities.
 *
 * Tone marks are converted to numeric tones rather than re-derived from hanzi.
 * Polyphonic characters mean re-derivation frequently disagrees with the
 * official syllabus, so the syllabus pinyin is treated as authoritative.
 */

const TONE_MARK_MAP: Record<string, { base: string; tone: 1 | 2 | 3 | 4 }> = {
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
  ǖ: { base: "v", tone: 1 },
  ǘ: { base: "v", tone: 2 },
  ǚ: { base: "v", tone: 3 },
  ǜ: { base: "v", tone: 4 },
  ü: { base: "v", tone: 0 as never },
};

const TONE_CHARS = new Set(Object.keys(TONE_MARK_MAP));

export interface Syllable {
  /** Tone-marked, e.g. "nǐ". */
  marked: string;
  /** ASCII with digit, e.g. "ni3". Neutral tone is 0. */
  numeric: string;
  /** 0-4. */
  tone: 0 | 1 | 2 | 3 | 4;
  /** Base letters without tone marks, e.g. "ni". */
  plain: string;
}

/**
 * Split a pinyin string into syllables.
 *
 * Handles space-separated pinyin, hyphenated entries from CC-CEDICT
 * (jīngcǎi-fēnchéng), and apostrophe-separated syllables (Xī'ān).
 */
export function splitSyllables(pinyin: string): string[] {
  return pinyin
    .trim()
    .split(/[\s\-'’]+/)
    .filter(Boolean);
}

export function analyzeSyllable(syllable: string): Syllable {
  let tone: 0 | 1 | 2 | 3 | 4 = 0;
  let plain = "";
  let hasMark = false;

  for (const char of syllable) {
    const hit = TONE_MARK_MAP[char];
    if (hit) {
      plain += hit.base;
      if (hit.tone) {
        tone = hit.tone;
        hasMark = true;
      }
    } else if (char === "ü") {
      plain += "v";
    } else {
      plain += char;
    }
  }

  if (!hasMark) {
    // No tone mark at all means neutral tone (e.g. 的 de, 吗 ma).
    tone = 0;
  }

  return {
    marked: syllable,
    numeric: `${plain}${tone}`,
    tone,
    plain,
  };
}

export function toNumeric(pinyin: string): string {
  return splitSyllables(pinyin).map((s) => analyzeSyllable(s).numeric).join(" ");
}

const MARKED_VOWELS: Record<string, readonly string[]> = {
  a: ["ā", "á", "ǎ", "à"],
  e: ["ē", "é", "ě", "è"],
  i: ["ī", "í", "ǐ", "ì"],
  o: ["ō", "ó", "ǒ", "ò"],
  u: ["ū", "ú", "ǔ", "ù"],
  ü: ["ǖ", "ǘ", "ǚ", "ǜ"],
};

/**
 * Numeric pinyin back to tone marks: `nu3 li4` -> `nǔ lì`.
 *
 * Needed for vocabulary built from CC-CEDICT, whose `[pinyin]` field is numeric.
 * The placement rules are the standard ones, in order: a vowel `a` or `e` takes
 * the mark wherever it falls, `ou` marks the `o`, and otherwise the mark goes on
 * the last vowel — which is what puts it on the `u` of `iu` and the `i` of `ui`
 * without a table of every final.
 *
 * Neutral tone (5, or a syllable with no digit) is left unmarked, and `v` or
 * `u:` becomes `ü`, which is how CEDICT writes it.
 */
export function numericToMarked(numeric: string): string {
  return numeric
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(markSyllable)
    .join(" ");
}

function markSyllable(syllable: string): string {
  const parsed = /^(.*?)([1-5])$/.exec(syllable);
  const body = (parsed ? parsed[1]! : syllable)
    .replace(/u:/gi, "ü")
    .replace(/v/gi, "ü");
  const tone = parsed ? Number(parsed[2]) : 0;
  if (tone === 0 || tone === 5) return body;

  const lower = body.toLowerCase();
  let at = lower.indexOf("a");
  if (at < 0) at = lower.indexOf("e");
  if (at < 0) at = lower.indexOf("o");
  if (at < 0) {
    for (let index = lower.length - 1; index >= 0; index -= 1) {
      if ("iuü".includes(lower[index]!)) {
        at = index;
        break;
      }
    }
  }
  if (at < 0) return body;

  const vowel = lower[at] as keyof typeof MARKED_VOWELS;
  const table = MARKED_VOWELS[vowel];
  if (!table) return body;
  const marked = table[tone - 1];
  if (!marked) return body;
  // Proper nouns arrive capitalised (Ā lā bó yǔ); keep the capital.
  const replacement = body[at] === body[at]!.toUpperCase() ? marked.toUpperCase() : marked;
  return body.slice(0, at) + replacement + body.slice(at + 1);
}

export function toneSequence(pinyin: string): Array<0 | 1 | 2 | 3 | 4> {
  return splitSyllables(pinyin).map((s) => analyzeSyllable(s).tone);
}

/** Primary tone of a multi-syllable word: the last non-neutral tone, else 0. */
export function primaryTone(pinyin: string): 0 | 1 | 2 | 3 | 4 {
  const tones = toneSequence(pinyin);
  for (let i = tones.length - 1; i >= 0; i -= 1) {
    if (tones[i] !== 0) return tones[i];
  }
  return 0;
}

/** Strip tone marks and spaces: used for search keys. */
export function plainPinyin(pinyin: string): string {
  return splitSyllables(pinyin).map((s) => analyzeSyllable(s).plain).join("");
}

/** The tone pair, e.g. "3-3" for 你好. Used by contrast drills. */
export function tonePairKey(pinyin: string): string {
  const tones = toneSequence(pinyin);
  if (tones.length < 2) return `${tones[0] ?? 0}`;
  return `${tones[0]}-${tones[tones.length - 1]}`;
}

/**
 * Tone sandhi: a 3rd tone followed by another 3rd tone is pronounced 2-3.
 * Used for feedback copy, never to rewrite stored syllabus data.
 */
export function applyToneSandhi(tones: Array<0 | 1 | 2 | 3 | 4>): Array<0 | 1 | 2 | 3 | 4> {
  const out = [...tones];
  for (let i = 0; i < out.length - 1; i += 1) {
    if (out[i] === 3 && out[i + 1] === 3) {
      out[i] = 2;
    }
  }
  return out;
}

export function isHanzi(text: string): boolean {
  return /^[\u4e00-\u9fff]+$/.test(text);
}

/**
 * True when a string should be tagged `lang="zh"`: it contains Han characters
 * and no Latin ones. Titles are the common case — a Chinese dialogue title
 * inside an English page is read out by an English voice unless it says which
 * language it is, and punctuation (`先生、女士`) must not disqualify it.
 */
export function isChineseText(text: string): boolean {
  return /[\u4e00-\u9fff]/.test(text) && !/[A-Za-z]/.test(text);
}

/** Split a sentence into hanzi characters, preserving order. */
export function hanziChars(text: string): string[] {
  return Array.from(text).filter((c) => /[\u4e00-\u9fff]/.test(c));
}
