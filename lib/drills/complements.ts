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
      "完 reports the action reaching its end. 好 would report a good or ready state, and the gloss asks about finishing, not quality.",
    options: [
      {
        zh: "我昨天看完了那本书。",
        failure: null,
        reason: "完 marks the reading as finished, and 了 marks that finish as realised.",
      },
      {
        zh: "我昨天看那本书。",
        failure: "missing-complement",
        reason:
          "Bare 看 reports an activity, not an outcome. Nothing in the sentence says the book was finished.",
      },
      {
        zh: "我昨天看好了那本书。",
        failure: "wrong-complement",
        reason:
          "好看在这里是“准备好了/看得合适”，不是“读完”。The gloss is about reaching the end, which is 完.",
      },
      {
        zh: "我昨天不看完那本书。",
        failure: "potential-form",
        reason:
          "A negated ability is 看不完, with 不 inside the complement. 不 before the verb negates the intention, not the outcome.",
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
      "好 is the result that means \"done and fit to use\". 完 only says the cooking stopped, which is true of a burnt dinner too.",
    options: [
      {
        zh: "妈妈做好饭了。",
        failure: null,
        reason: "好 marks the meal as ready, which is exactly what the gloss asks for.",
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
          "The negative potential is 做不好, with 不 before the complement. Placed before 做 it negates willingness.",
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
      "到 marks attainment: the search ended in the thing being obtained. 见 is for perceiving, so 买见 is not a phrase at all.",
    options: [
      {
        zh: "他终于买到了那本书。",
        failure: null,
        reason: "到 turns 买 into \"succeed in buying\", which is what the effort was for.",
      },
      {
        zh: "他终于买那本书了。",
        failure: "missing-complement",
        reason: "The effort and the 终于 have nothing to attach to without 到.",
      },
      {
        zh: "他终于买见了那本书。",
        failure: "wrong-complement",
        reason: "见 is a complement of perception (看见, 听见), not of obtaining. 买见 is not a phrase.",
      },
      {
        zh: "他终于买得那本书。",
        failure: "potential-form",
        reason:
          "得 is a potential marker and needs a complement after it (买得到). On its own it introduces nothing.",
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
      "见 reports the act of perceiving. 看 alone can mean \"look at\" or \"visit\", neither of which is what the gloss says happened.",
    options: [
      {
        zh: "我在车站看见他了。",
        failure: null,
        reason: "见 completes 看 into perception: the looking resulted in seeing.",
      },
      {
        zh: "我在车站看他了。",
        failure: "missing-complement",
        reason: "看他 means \"look at him\" or \"visit him\". Neither says you caught sight of him.",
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
          "The negative potential is 看不见. 不 before the verb would negate a decision to look.",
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
      "不住 marks an inability to hold on. 不 sits inside the complement; before the verb it would negate the attempt rather than the capacity.",
    options: [
      {
        zh: "这些名字太多了，我记不住。",
        failure: null,
        reason: "不住 is the potential negative for holding something in memory, and the gloss is about capacity.",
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
          "不 must sit before the complement: 记不住. Before 记 it reads as a refusal to memorise.",
      },
      {
        zh: "这些名字太多了，我记的住。",
        failure: "de-for-de",
        reason: "The potential marker is 得: 记得住. 的 turns the phrase into a relative clause.",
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
      "The inability is a potential complement, 看不清楚, not a plain negated verb. 清楚 is the degree the eye fails to reach.",
    options: [
      {
        zh: "黑板上的字太小，我看不清楚。",
        failure: null,
        reason: "看不清楚 reports the inability the gloss describes, with 不 inside the complement.",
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
          "不 must sit before 清楚, not before 看. 我不看清楚 describes a refusal, not an inability.",
      },
      {
        zh: "黑板上的字太小，我看的清楚。",
        failure: "de-for-de",
        reason: "The potential marker is 得, not 的. 看得清楚 is the form; 看的清楚 is a spelling error.",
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
      "错 is a result complement: the writing produced a wrong thing. 完 would only say the writing stopped.",
    options: [
      {
        zh: "那个字我写错了。",
        failure: null,
        reason: "错 reports the wrong result, which is the whole point of the gloss.",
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
        reason: "The negative potential is 写不错. 不 before the verb negates the intention.",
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
      "来 is chosen from the speaker's position. I am inside, so movement towards me is 进来; 进去 would describe going into somewhere I am not.",
    options: [
      {
        zh: "他敲门，我在里面，他进来了。",
        failure: null,
        reason: "进 is the direction and 来 is towards the speaker, who is inside.",
      },
      {
        zh: "他敲门，我在里面，他进去了。",
        failure: "direction-reversed",
        reason: "进去 moves away from the speaker, into a space the speaker is not in.",
      },
      {
        zh: "他敲门，我在里面，他进。",
        failure: "missing-complement",
        reason: "进 alone has no deictic anchor: it does not say whether he came in or went in.",
      },
      {
        zh: "他敲门，我在里面，他进的来。",
        failure: "de-for-de",
        reason: "The potential marker is 得: 进得来. 的 is the wrong character in that slot.",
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
      "来 is chosen from the speaker's position. The speaker is downstairs, so movement towards them is 下来; 下去 would be movement away.",
    options: [
      {
        zh: "他在楼上，我在楼下，他下来了。",
        failure: null,
        reason: "下 is the direction and 来 is towards the speaker, who is downstairs.",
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
        reason: "下 alone is a bare verb with no direction attached to the speaker's position.",
      },
      {
        zh: "他在楼上，我在楼下，他下的来。",
        failure: "de-for-de",
        reason: "The potential marker is 得: 下得来. 的 is the wrong character in that slot.",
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
      "起来 marks the start of a state. 笑 alone is the event; 笑起来 is the burst, which is what \"burst out\" reports.",
    options: [
      {
        zh: "他看了那本书，笑了起来。",
        failure: null,
        reason: "起来 is the inchoative: the laughing began and kept going.",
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
          "下来 marks a state continuing or winding down from a high point; the burst is 起来.",
      },
      {
        zh: "他看了那本书，笑得很起来。",
        failure: "de-for-de",
        reason:
          "得 before a complement introduces degree (笑得很大声). It cannot stand before 起来, which is not a degree.",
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
      "出来 marks emergence: something that was inside the head becomes visible. 进去 would be the opposite direction.",
    options: [
      {
        zh: "我想了半天，终于想出来了。",
        failure: null,
        reason: "出来 is the emergence of an idea: it came out of the thinking.",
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
          "The negative potential is 想不出来, with 不 before 出来. 不 before the verb negates the thinking.",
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
      "下去 marks continuation from now forward. 下来 marks having persisted up to a point and stopping there, which is the opposite of an open-ended instruction.",
    options: [
      {
        zh: "这件事很难，请你们坚持下去。",
        failure: null,
        reason: "下去 carries the action forward from the moment of speaking, which is what 请 asks for.",
      },
      {
        zh: "这件事很难，请你们坚持。",
        failure: "missing-complement",
        reason: "坚持 alone is the bare verb. Nothing in it points forward from here.",
      },
      {
        zh: "这件事很难，请你们坚持下来。",
        failure: "wrong-complement",
        reason:
          "下来 describes having lasted up to a stopping point. An instruction to keep going is 下去, not 下来.",
      },
      {
        zh: "这件事很难，请你们坚持的下去。",
        failure: "de-for-de",
        reason: "The potential marker is 得: 坚持得下去. 的 makes it a relative clause instead.",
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
      "Ability is expressed with 得 inside the verb phrase: 看得懂. The bare 看懂 reports that you did understand, which is a different claim.",
    options: [
      {
        zh: "这本书不深，你看得懂。",
        failure: null,
        reason: "得 marks the ability, and 懂 is the result that ability reaches.",
      },
      {
        zh: "这本书不深，你看懂。",
        failure: "potential-form",
        reason:
          "看懂 reports a completed act of understanding. As a statement of ability it is missing 得.",
      },
      {
        zh: "这本书不深，你不看懂。",
        failure: "potential-form",
        reason:
          "不 belongs inside the complement: 看不懂. Before 看 it reads as a refusal to look.",
      },
      {
        zh: "这本书不深，你看的懂。",
        failure: "de-for-de",
        reason: "The potential marker is 得, not 的. 的 would make it a relative clause.",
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
      "The inability is 听不见, with 不 inside the complement. 不听见 negates the act of hearing rather than the ability to hear.",
    options: [
      {
        zh: "外面很吵，我听不见他说话。",
        failure: null,
        reason: "不 inside 听见 is the potential negative: the sound does not reach me.",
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
          "不 must sit before 见, not before 听. 我不听见 negates a decision, not an ability.",
      },
      {
        zh: "外面很吵，我听的见他说话。",
        failure: "de-for-de",
        reason: "The potential marker is 得: 听得见. 的 turns the phrase into a relative clause.",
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
      "着 (zháo) is the result of a search succeeding, so its potential negative is 找不着. 不 before 找 negates the attempt, which is the one thing he has already made.",
    options: [
      {
        zh: "那本书很难找，他找不着。",
        failure: null,
        reason: "不 inside the complement denies the success, not the searching.",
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
          "The negative potential is 找不着. 不 before 找 negates his willingness to look.",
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
