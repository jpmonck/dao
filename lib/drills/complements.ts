/**
 * Complement bank: fifteen sentences rewritten with the right complement.
 *
 * The atlas milestone `grammar.complements` asks for fifteen sentences rewritten
 * with the right complement, plus a narrated sequence using directionals. This
 * module supplies the first half: a base sentence, an English gloss that pins the
 * intended meaning, and four rewrites — one grammatical, three that fail in the
 * ways the complement system actually fails (see `complements-grade.ts`).
 *
 * The gloss is doing real work. 我看完那本书 and 我看好那本书 are both grammatical
 * sentences; only the gloss ("to the end" versus "properly, ready") says which
 * one the prompt wants. Without it the drill would be asking for a preference
 * rather than a complement.
 *
 * Coverage is deliberate: five items per class.
 *   - result (完 好 到 见 懂 清楚 错 开 着): the outcome is lexical and the choice
 *     between 完 and 好 is the skill.
 *   - direction (来 去 起来 出来 下去): 来/去 depends on where the speaker is, and
 *     the compound forms are idiomatic rather than compositional.
 *   - potential (得/不): the negative potential is 看不懂, never 不看完.
 *
 * Every item is authored for this drill. None is an official HSK sentence: the
 * syllabus does not ship a 补语 transformation set, and inventing corpus
 * provenance would be worse than admitting authorship.
 *
 * Pure and deterministic: no Math.random, no clock, no filesystem. Seeded
 * generation shuffles item order and option position, so a retry is not the same
 * test twice while the set of items stays fixed.
 */

import type { HskBand } from "@/content/schema";

import type {
  ComplementFailureMode,
  ComplementGradeOption,
  ComplementKind,
} from "./complements-grade";

export interface ComplementOption extends ComplementGradeOption {}

export interface ComplementItem {
  /** Stable; safe as a React key and as the practice-log exercise id. */
  id: string;
  band: HskBand;
  kind: ComplementKind;
  /** The plain sentence, before the complement is chosen. */
  base: string;
  /** English gloss that pins *which* outcome is meant. */
  gloss: string;
  /** The complement under test, shown after the answer. */
  complement: string;
  /** Four unique rewrites; `answerIndex` marks the grammatical one. */
  options: ComplementOption[];
  answerIndex: number;
  /** The grammatical rewrite, repeated so the drill need not search options. */
  answer: string;
  /** Why the grammatical one works and the others do not. */
  why: string;
}

interface ComplementItemSource extends Omit<ComplementItem, "options" | "answerIndex" | "answer"> {
  /**
   * Authored order: the grammatical option is always first. Generation shuffles
   * it, so option position is never a clue.
   */
  options: readonly [ComplementOption, ComplementOption, ComplementOption, ComplementOption];
}

/**
 * The bank. Fifteen items is the milestone's number, not a sample of a larger
 * bank: every item appears in every set, only the order changes.
 */
const BANK: readonly ComplementItemSource[] = [
  // -------------------------------------------------------------- result ---
  {
    id: "comp.01",
    band: 3,
    kind: "result",
    base: "我昨天看那本书。",
    gloss: "I read that book yesterday — all of it, to the last page.",
    complement: "完",
    why:
      "完 shows the action reached its end. 好 would show a good or ready state, and the gloss asks about finishing, not quality.",
    options: [
      {
        zh: "我昨天看完了那本书。",
        failure: null,
        reason: "完 shows the reading reached the end, and 了 shows it is done.",
      },
      {
        zh: "我昨天看那本书。",
        failure: "missing-complement",
        reason:
          "看 on its own says you read, not that you finished. Nothing here says the book was read to the end.",
      },
      {
        zh: "我昨天看好了那本书。",
        failure: "wrong-complement",
        reason:
          "Here 好看 means 'looks good' or 'is ready', not 'finished reading'. The gloss is about reaching the end, which is 完.",
      },
      {
        zh: "我昨天不看完那本书。",
        failure: "potential-form",
        reason:
          "To say 'cannot finish reading' you need 看不完, with 不 before 完. 不看完 sounds like not intending to finish.",
      },
    ],
  },
  {
    id: "comp.02",
    band: 3,
    kind: "result",
    base: "妈妈做饭了。",
    gloss: "Mum has cooked — the meal is ready to eat.",
    complement: "好",
    why:
      "好 means 'done and fit to use'. 完 only says the cooking stopped, which is true of a burnt dinner too.",
    options: [
      {
        zh: "妈妈做好饭了。",
        failure: null,
        reason: "好 shows the meal is ready, which is exactly what the gloss says.",
      },
      {
        zh: "妈妈做饭了。",
        failure: "missing-complement",
        reason: "This says cooking happened, not that the food is ready.",
      },
      {
        zh: "妈妈做完饭了。",
        failure: "wrong-complement",
        reason:
          "完 says the cooking is over. It does not promise the meal is ready — 做完 can describe a disaster.",
      },
      {
        zh: "妈妈不做好饭。",
        failure: "potential-form",
        reason:
          "To say 'cannot do it well' you need 做不好, with 不 before 好. 不做好 sounds like refusing to do it well.",
      },
    ],
  },
  {
    id: "comp.03",
    band: 3,
    kind: "result",
    base: "他终于买那本书了。",
    gloss: "He finally managed to buy that book — it was hard to find.",
    complement: "到",
    why:
      "到 shows the search ended in getting the thing. 见 is for seeing and hearing, so 买见 is never used.",
    options: [
      {
        zh: "他终于买到了那本书。",
        failure: null,
        reason: "到 shows the buying succeeded, which is what the effort was for.",
      },
      {
        zh: "他终于买那本书了。",
        failure: "missing-complement",
        reason: "Without 到, nothing shows that the effort led to getting the book.",
      },
      {
        zh: "他终于买见了那本书。",
        failure: "wrong-complement",
        reason: "见 is for seeing and hearing (看见, 听见), not for getting. 买见 is not a real phrase.",
      },
      {
        zh: "他终于买得那本书。",
        failure: "potential-form",
        reason:
          "得 only shows ability when an ending follows it, as in 买得到. On its own it does not fit here.",
      },
    ],
  },
  {
    id: "comp.04",
    band: 3,
    kind: "result",
    base: "我在车站看他了。",
    gloss: "I saw him at the station — my eyes caught him.",
    complement: "见",
    why:
      "见 reports actually seeing something. 看 alone can mean 'look at' or 'visit', neither of which is what the gloss says happened.",
    options: [
      {
        zh: "我在车站看见他了。",
        failure: null,
        reason: "见 shows the looking ended in seeing: 看见 means to catch sight of.",
      },
      {
        zh: "我在车站看他了。",
        failure: "missing-complement",
        reason: "看他 means 'look at him' or 'visit him'. Neither says you caught sight of him.",
      },
      {
        zh: "我在车站看完了。",
        failure: "wrong-complement",
        reason: "完 is about finishing an activity; there is no activity here to finish.",
      },
      {
        zh: "我在车站不看见他。",
        failure: "potential-form",
        reason:
          "The way to say 'cannot see' is 看不见. 不 before 看 sounds like refusing to look.",
      },
    ],
  },
  {
    id: "comp.05",
    band: 4,
    kind: "potential",
    base: "这些名字太多了，我记。",
    gloss: "There are too many names — I am unable to remember them.",
    complement: "记不住",
    why:
      "不住 shows you cannot hold on. 不 goes inside the ending; before the verb it would say you refuse to try rather than that you cannot.",
    options: [
      {
        zh: "这些名字太多了，我记不住。",
        failure: null,
        reason: "不住 shows the memory does not hold: you cannot keep them in mind, which is what the gloss says.",
      },
      {
        zh: "这些名字太多了，我记了。",
        failure: "missing-complement",
        reason: "记了 says you memorised. It says nothing about whether they stayed.",
      },
      {
        zh: "这些名字太多了，我不记住。",
        failure: "potential-form",
        reason:
          "不 goes inside the ending: 记不住. 我不记住 sounds like refusing to memorise.",
      },
      {
        zh: "这些名字太多了，我记的住。",
        failure: "de-for-de",
        reason: "The right character is 得: 记得住. 的 belongs in sentences like 我写的字, not here.",
      },
    ],
  },
  {
    id: "comp.06",
    band: 4,
    kind: "potential",
    base: "黑板上的字太小，我看那行字。",
    gloss: "The writing on the board is too small — I cannot make that line out.",
    complement: "不清楚",
    why:
      "The sentence is about not being able to see clearly: 看不清楚. 清楚 is how far seeing fails to reach.",
    options: [
      {
        zh: "黑板上的字太小，我看不清楚。",
        failure: null,
        reason: "看不清楚 says you cannot make it out, with 不 inside the ending.",
      },
      {
        zh: "黑板上的字太小，我看那行字。",
        failure: "missing-complement",
        reason: "This says you looked. The gloss is about not managing to read it.",
      },
      {
        zh: "黑板上的字太小，我不看清楚。",
        failure: "potential-form",
        reason:
          "不 goes before 清楚, not before 看. 我不看清楚 sounds like refusing to look, not being unable to see.",
      },
      {
        zh: "黑板上的字太小，我看的清楚。",
        failure: "de-for-de",
        reason: "The right character is 得, not 的. 看得清楚 is correct; 看的清楚 is a spelling mistake.",
      },
    ],
  },
  {
    id: "comp.07",
    band: 3,
    kind: "result",
    base: "那个字我写了。",
    gloss: "I wrote that character — with the strokes in the wrong place.",
    complement: "错",
    why:
      "错 shows the writing came out wrong. 完 would only say the writing stopped.",
    options: [
      {
        zh: "那个字我写错了。",
        failure: null,
        reason: "错 shows the writing came out wrong, which is the whole point of the gloss.",
      },
      {
        zh: "那个字我写了。",
        failure: "missing-complement",
        reason: "This says the character was written, not that it came out wrong.",
      },
      {
        zh: "那个字我写完了。",
        failure: "wrong-complement",
        reason: "完 is about finishing the writing, and a finished wrong character is still wrong.",
      },
      {
        zh: "那个字我不写错。",
        failure: "potential-form",
        reason: "To say 'cannot write it right' you need 写不错. 不写错 sounds like not intending to write it wrong.",
      },
    ],
  },
  {
    id: "comp.08",
    band: 3,
    kind: "direction",
    base: "他敲门，我在里面，他进。",
    gloss: "He knocked; I was inside, and he came in to me.",
    complement: "进来",
    why:
      "来 shows movement towards the speaker. I am inside, so coming towards me is 进来; 进去 describes going somewhere I am not.",
    options: [
      {
        zh: "他敲门，我在里面，他进来了。",
        failure: null,
        reason: "进 shows the direction and 来 shows movement towards me; I am inside.",
      },
      {
        zh: "他敲门，我在里面，他进去了。",
        failure: "direction-reversed",
        reason: "进去 moves away from the speaker, into a place the speaker is not.",
      },
      {
        zh: "他敲门，我在里面，他进。",
        failure: "missing-complement",
        reason: "进 on its own does not say whether he came in towards me or went in away from me.",
      },
      {
        zh: "他敲门，我在里面，他进的来。",
        failure: "de-for-de",
        reason: "The right character is 得: 进得来. 的 is wrong there.",
      },
    ],
  },
  {
    id: "comp.09",
    band: 4,
    kind: "direction",
    base: "他在楼上，我在楼下，他下。",
    gloss: "He was upstairs and I was downstairs — he came down to me.",
    complement: "下来",
    why:
      "来 shows movement towards the speaker. The speaker is downstairs, so coming towards them is 下来; 下去 is movement away.",
    options: [
      {
        zh: "他在楼上，我在楼下，他下来了。",
        failure: null,
        reason: "下 shows the direction and 来 shows movement towards me; I am downstairs.",
      },
      {
        zh: "他在楼上，我在楼下，他下去了。",
        failure: "direction-reversed",
        reason:
          "下去 is movement away from the speaker. He cannot go down and away from the person waiting downstairs.",
      },
      {
        zh: "他在楼上，我在楼下，他下。",
        failure: "missing-complement",
        reason: "下 on its own does not say whether he came down to me or went down away from me.",
      },
      {
        zh: "他在楼上，我在楼下，他下的来。",
        failure: "de-for-de",
        reason: "The right character is 得: 下得来. 的 is wrong there.",
      },
    ],
  },
  // ---------------------------------------------------------- direction ---
  {
    id: "comp.10",
    band: 4,
    kind: "direction",
    base: "他看了那本书，笑了。",
    gloss: "He looked at the book and burst out laughing.",
    complement: "起来",
    why:
      "起来 shows the start of a state. 笑 alone is just the event; 笑起来 is the sudden burst that 'burst out' describes.",
    options: [
      {
        zh: "他看了那本书，笑了起来。",
        failure: null,
        reason: "起来 shows the laughing started suddenly and kept going.",
      },
      {
        zh: "他看了那本书，笑了。",
        failure: "missing-complement",
        reason: "This reports laughing, not the sudden start of it.",
      },
      {
        zh: "他看了那本书，笑了下来。",
        failure: "wrong-complement",
        reason:
          "下来 shows a state carrying on or winding down from a high point; a sudden burst is 起来.",
      },
      {
        zh: "他看了那本书，笑得很起来。",
        failure: "de-for-de",
        reason:
          "得 before an ending shows degree (笑得很大声). It cannot go before 起来, which is not a degree.",
      },
    ],
  },
  {
    id: "comp.11",
    band: 4,
    kind: "direction",
    base: "我想了半天，想那个办法了。",
    gloss: "I thought about it for ages, and the idea finally came out.",
    complement: "出来",
    why:
      "出来 shows something coming into view: an idea that was inside the head comes out. 进去 would be the opposite direction.",
    options: [
      {
        zh: "我想了半天，终于想出来了。",
        failure: null,
        reason: "出来 shows an idea coming out of the thinking.",
      },
      {
        zh: "我想了半天，终于想了。",
        failure: "missing-complement",
        reason: "想了 reports the thinking. Nothing emerges from it.",
      },
      {
        zh: "我想了半天，终于想进去了。",
        failure: "direction-reversed",
        reason: "进去 is movement inward. An idea that surfaces is 出来, not 进去.",
      },
      {
        zh: "我想了半天，终于不出来。",
        failure: "potential-form",
        reason:
          "The way to say 'cannot think it out' is 想不出来, with 不 before 出来. 不 before the verb sounds like not thinking at all.",
      },
    ],
  },
  {
    id: "comp.12",
    band: 4,
    kind: "direction",
    base: "这件事很难，请你们坚持。",
    gloss: "This is hard — keep at it, from here on, with no end in sight.",
    complement: "下去",
    why:
      "下去 shows the action continuing from now on. 下来 shows lasting up to a certain point and stopping, the opposite of an open-ended request.",
    options: [
      {
        zh: "这件事很难，请你们坚持下去。",
        failure: null,
        reason: "下去 carries the action forward from the moment of speaking, which is what 请 asks for.",
      },
      {
        zh: "这件事很难，请你们坚持。",
        failure: "missing-complement",
        reason: "坚持 on its own does not carry the action forward from now.",
      },
      {
        zh: "这件事很难，请你们坚持下来。",
        failure: "wrong-complement",
        reason:
          "下来 describes lasting up to a stopping point. An instruction to keep going is 下去, not 下来.",
      },
      {
        zh: "这件事很难，请你们坚持的下去。",
        failure: "de-for-de",
        reason: "The right character is 得: 坚持得下去. 的 would turn it into a description like 我写的字 instead.",
      },
    ],
  },
  // ---------------------------------------------------------- potential ---
  {
    id: "comp.13",
    band: 4,
    kind: "potential",
    base: "这本书不深，你看。",
    gloss: "The book is not hard — you are able to read it.",
    complement: "看得懂",
    why:
      "得 inside the phrase shows ability: 看得懂. Plain 看懂 says you did understand, which is a different claim.",
    options: [
      {
        zh: "这本书不深，你看得懂。",
        failure: null,
        reason: "得 shows ability, and 懂 is the result you reach.",
      },
      {
        zh: "这本书不深，你看懂。",
        failure: "potential-form",
        reason:
          "看懂 says you did understand. To say you are able to understand, add 得: 看得懂.",
      },
      {
        zh: "这本书不深，你不看懂。",
        failure: "potential-form",
        reason:
          "不 goes inside the ending: 看不懂. 不看懂 sounds like refusing to look.",
      },
      {
        zh: "这本书不深，你看的懂。",
        failure: "de-for-de",
        reason: "The right character is 得, not 的. 的 would turn it into a description instead.",
      },
    ],
  },
  {
    id: "comp.14",
    band: 4,
    kind: "potential",
    base: "外面很吵，我听他说话。",
    gloss: "It is noisy outside — I am unable to hear him.",
    complement: "听不见",
    why:
      "The inability is 听不见, with 不 inside the ending. 不听见 denies the act of hearing rather than the ability to hear.",
    options: [
      {
        zh: "外面很吵，我听不见他说话。",
        failure: null,
        reason: "不 inside 听见 shows inability: the sound does not reach me.",
      },
      {
        zh: "外面很吵，我听他说话。",
        failure: "missing-complement",
        reason: "This reports listening, which is exactly what the noise prevents.",
      },
      {
        zh: "外面很吵，我不听见他说话。",
        failure: "potential-form",
        reason:
          "不 goes before 见, not before 听. 我不听见 sounds like choosing not to listen, not being unable to hear.",
      },
      {
        zh: "外面很吵，我听的见他说话。",
        failure: "de-for-de",
        reason: "The right character is 得: 听得见. 的 turns the phrase into a description instead.",
      },
    ],
  },
  {
    id: "comp.15",
    band: 4,
    kind: "potential",
    base: "那本书很难找，他找那本书。",
    gloss: "That book is hard to find — he is unable to find it.",
    complement: "找不着",
    why:
      "着 (zháo) is a search succeeding, so its 'cannot' form is 找不着. 不 before 找 says he will not try, which is not the point here.",
    options: [
      {
        zh: "那本书很难找，他找不着。",
        failure: null,
        reason: "不 inside the ending denies success, not the searching.",
      },
      {
        zh: "那本书很难找，他找了。",
        failure: "missing-complement",
        reason: "找了 says he searched. The gloss says the search failed.",
      },
      {
        zh: "那本书很难找，他找完了。",
        failure: "wrong-complement",
        reason: "完 means the searching ended. Giving up ends the search too, so 完 cannot mean failure.",
      },
      {
        zh: "那本书很难找，他不找着。",
        failure: "potential-form",
        reason:
          "To say 'cannot find it' you need 找不着. 不找着 sounds like he is unwilling to look.",
      },
    ],
  },
];

export const COMPLEMENT_ITEM_COUNT = BANK.length;

/** How many items test each class, for the page's coverage line. */
export function complementKindCounts(): Record<ComplementKind, number> {
  const counts: Record<ComplementKind, number> = { result: 0, direction: 0, potential: 0 };
  for (const item of BANK) counts[item.kind] += 1;
  return counts;
}

/** How often each failure mode appears as a distractor. */
export function complementFailureCounts(): Record<ComplementFailureMode, number> {
  const counts: Record<ComplementFailureMode, number> = {
    "missing-complement": 0,
    "wrong-complement": 0,
    "potential-form": 0,
    "direction-reversed": 0,
    "de-for-de": 0,
  };
  for (const item of BANK) {
    for (const option of item.options) {
      if (option.failure) counts[option.failure] += 1;
    }
  }
  return counts;
}

// --- deterministic order ------------------------------------------------------

type Rng = () => number;

/**
 * Mulberry32, the same tiny generator the other drills use. Copied rather than
 * imported so a seed helper does not drag the corpus loader in.
 */
function makeRng(seed: number): Rng {
  let state = Number.isFinite(seed) ? Math.floor(seed) >>> 0 : 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const swap = out[i]!;
    out[i] = out[j]!;
    out[j] = swap;
  }
  return out;
}

function materialize(source: ComplementItemSource, options: ComplementOption[]): ComplementItem {
  const answerIndex = options.findIndex((option) => option.failure === null);
  return {
    ...source,
    options,
    answerIndex,
    answer: answerIndex >= 0 ? options[answerIndex]!.zh : "",
  };
}

export interface ComplementGenerateOptions {
  /** Same seed, same order. Defaults to 1 so an unparameterised page is stable. */
  seed?: number;
}

/**
 * The fifteen items in seeded order.
 *
 * Both item order and option order are shuffled, because a fixed "correct answer
 * is A" pattern would let a learner pass without reading the sentence.
 */
export function generateComplementItems(options: ComplementGenerateOptions = {}): ComplementItem[] {
  const rng = makeRng(options.seed ?? 1);
  return shuffle(BANK, rng).map((source) => materialize(source, shuffle(source.options, rng)));
}
