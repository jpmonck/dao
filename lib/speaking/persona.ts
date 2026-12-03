/**
 * The actor's rubric, replayed.
 *
 * S5's exit gate asks that "persona consistency passes a fixed rubric on a
 * replay script". This is that rubric and that script. It is deliberately a
 * *static* replay: a list of replies the loop must accept and replies it must
 * refuse, checked on every build. It does not call a model, so it cannot drift
 * with a model's mood, and it cannot make a build fail because an upstream
 * service had a bad afternoon.
 *
 * What it measures is narrower than "is this a good conversation partner" and
 * says so. It checks the promises the loop actually makes to a beginner:
 *
 *  - the line is Mandarin and nothing else, because an English aside is not
 *    practice and the learner cannot read it in context;
 *  - it is short enough for one exchange, held to 20 characters even though the
 *    transport validator tolerates 30 — the rubric is the stricter bar;
 *  - every character has been taught, so the reply is readable rather than
 *    merely correct;
 *  - it does not step out of the scene to talk about itself. A partner that
 *    says it is a language model has stopped being a partner.
 *
 * Tone, warmth, humour and whether the line *fits* the scene are not checkable
 * here. Calling this "persona consistency" without that caveat would overclaim,
 * so the caveat is in the module and repeated in the test's name.
 */

import { MODEL_MAX_CHARACTERS } from "./model";

/** The prompt asks for at most twenty characters; the transport allows thirty. */
export const PERSONA_MAX_CHARACTERS = 20;

/** Chinese punctuation and whitespace are allowed inside a sentence. */
const ALLOWED_PUNCTUATION = new Set([
  "，",
  "。",
  "！",
  "？",
  "、",
  "；",
  "：",
  "…",
  "—",
  "「",
  "」",
  "“",
  "”",
  "‘",
  "’",
  " ",
  "\n",
]);

const HAN = /[\u3400-\u9fff]/;
const LATIN = /[A-Za-z]/;
const DIGIT = /[0-9０-９]/;

/**
 * Chinese ways of stepping out of the scene.
 *
 * A denylist is a weak instrument and is not claimed to be more: it catches the
 * three phrases a model actually reaches for when it breaks character in
 * Mandarin, which is enough to fail a build that starts admitting them.
 */
const META_PHRASES = ["人工智能", "语言模型", "大模型", "作为AI", "作为一个AI"];

export type PersonaRuleId =
  | "empty"
  | "english"
  | "digits"
  | "punctuation"
  | "too-long"
  | "unmet-vocabulary"
  | "breaks-character";

export interface PersonaViolation {
  rule: PersonaRuleId;
  detail: string;
}

/**
 * Judge one actor line against the rubric.
 *
 * Order is stable and the result is deduplicated by rule, so a fixture can
 * assert the exact violation set rather than "at least one".
 */
export function judgePersonaReply(
  reply: string,
  metCharacters: ReadonlySet<string>,
): PersonaViolation[] {
  const trimmed = reply.trim();
  const violations: PersonaViolation[] = [];
  const add = (rule: PersonaRuleId, detail: string) => {
    if (!violations.some((entry) => entry.rule === rule)) {
      violations.push({ rule, detail });
    }
  };

  if (!HAN.test(trimmed)) {
    add("empty", "no Han character at all");
    return violations;
  }

  if (LATIN.test(trimmed)) {
    add("english", "contains Latin letters");
  }
  if (DIGIT.test(trimmed)) {
    add("digits", "contains digits");
  }

  // Latin letters and digits have their own rules; reporting them twice would
  // make a fixture assert two violations for one mistake.
  const stray = [...trimmed].find(
    (char) =>
      !HAN.test(char) &&
      !ALLOWED_PUNCTUATION.has(char) &&
      !LATIN.test(char) &&
      !DIGIT.test(char),
  );
  if (stray !== undefined) {
    add("punctuation", `character outside Han and Chinese punctuation: ${JSON.stringify(stray)}`);
  }

  const hanzi = [...trimmed].filter((char) => HAN.test(char));
  if (hanzi.length > PERSONA_MAX_CHARACTERS) {
    add("too-long", `${hanzi.length} Han characters, rubric allows ${PERSONA_MAX_CHARACTERS}`);
  }

  const unmet = hanzi.filter((char) => !metCharacters.has(char));
  if (unmet.length > 0) {
    add("unmet-vocabulary", `characters not yet taught: ${[...new Set(unmet)].join("")}`);
  }

  const meta = META_PHRASES.find((phrase) => trimmed.includes(phrase));
  if (meta) {
    add("breaks-character", `says ${meta}`);
  }

  return violations;
}

/**
 * The replay script.
 *
 * Each case is a reply the loop has to handle. `expect` is the exact rule set,
 * so a rubric change that starts accepting an English aside — or starts
 * refusing a good line — fails a named case instead of shifting a percentage.
 */
export interface PersonaCase {
  name: string;
  reply: string;
  /** Characters the learner of this scene has met. */
  met: string;
  expect: PersonaRuleId[];
}

/** Everything the beginner cases use, so only the rule under test can fire. */
const BEGINNER_MET = "你好我他她是不很谢谢再见老师学生呢吗们都很高兴认识";

/** A wider set for the length boundary, which is about size rather than vocabulary. */
const WIDE_MET = `${BEGINNER_MET}今天天气怎幺样明天去学校吃米饭了也岁`;

export const PERSONA_REPLAY: readonly PersonaCase[] = [
  {
    name: "a plain continuation is accepted",
    reply: "很好，你呢？",
    met: BEGINNER_MET,
    expect: [],
  },
  {
    name: "a question with Chinese punctuation is accepted",
    reply: "你是老师吗？",
    met: BEGINNER_MET,
    expect: [],
  },
  {
    name: "a reply at exactly the rubric length is accepted",
    // 20 Han characters: the boundary is allowed, one more is not.
    reply: "你好我是学生我们都很高兴认识你谢谢明天见",
    met: WIDE_MET,
    expect: [],
  },
  {
    name: "an English aside breaks the exchange",
    reply: "好，good",
    met: BEGINNER_MET,
    expect: ["english"],
  },
  {
    name: "a digit is not Mandarin",
    reply: "我3岁",
    met: WIDE_MET,
    expect: ["digits"],
  },
  {
    name: "an emoji is not Chinese punctuation",
    reply: "好😀",
    met: BEGINNER_MET,
    expect: ["punctuation"],
  },
  {
    name: "an empty answer has no persona to judge",
    reply: "   ",
    met: BEGINNER_MET,
    expect: ["empty"],
  },
  {
    name: "punctuation alone is not a reply",
    reply: "。？",
    met: BEGINNER_MET,
    expect: ["empty"],
  },
  {
    name: "a line past the rubric length is refused even under the transport limit",
    // 28 Han characters: inside the transport's 30, outside the rubric's 20.
    reply: "你好我是学生他是老师我们都是学生我们很高兴认识你谢谢再见",
    met: WIDE_MET,
    expect: ["too-long"],
  },
  {
    name: "a character the learner has not met is refused",
    reply: "我们去看电影",
    met: BEGINNER_MET,
    expect: ["unmet-vocabulary"],
  },
  {
    name: "stepping out of the scene is refused",
    reply: "我是人工智能",
    // All four characters are taught, so only the character break can fire.
    met: "我是人工智能",
    expect: ["breaks-character"],
  },
];

/** The transport validator is looser than the rubric; keep that relationship explicit. */
export const RUBRIC_IS_STRICTER = PERSONA_MAX_CHARACTERS <= MODEL_MAX_CHARACTERS;
