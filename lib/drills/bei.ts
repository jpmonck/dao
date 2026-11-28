/**
 * 把/被 transformation bank.
 *
 * The atlas milestone `grammar.bei` asks for fifteen sentences converted into
 * 把/被 forms, each with an explanation of when the form is preferred. This
 * module supplies fifteen ordinary SVO or topic-comment prompts, one
 * grammatical rendering and three distractors that fail in the ways the
 * construction actually fails. It is a recognition drill, not a production
 * test: a learner picks one of four renderings, so a right answer shows that
 * the shape is recognisable, not that it can be written. The one-line `why`
 * samples the "when is each preferred?" half; it does not elicit it.
 *
 * Provenance:
 *   - `source: "corpus"` (bei.01-bei.10): the grammatical option is an official
 *     HSK 3-6 example sentence. Where that example is already a 把/被 sentence,
 *     `base` is the same sentence with the construction unwound into ordinary
 *     SVO (bei.01, 02, 03, 05, 06, 07) or, for the 被 examples, the active
 *     sentence that the official passive reports (bei.08, 09, 10).
 *     bei.04's official example uses 将, the formal written twin of 把; the
 *     drill uses 把 and keeps the official result complements.
 *   - `source: "authored"` (bei.11-bei.15): written for this drill. They are
 *     not official sentences and are labelled as authored in the UI.
 *
 * Each distractor carries exactly one of the five failure modes defined in
 * `bei-grade.ts`: wrong marker position, 被 with a bare or unpassivisable verb,
 * a missing result/place complement, swapped doer and object, or a bare verb
 * with no endpoint. They are authored as whole sentences, never as random word
 * shuffles, because a shuffle tests word order and the construction is about
 * argument structure and endpoints.
 *
 * The roles-swapped distractors put an inanimate object in the doer slot (a
 * password forgetting, a dictionary borrowing). That is a selectional violation,
 * not merely a different event, which is why the swapped sentence is not
 * grammatical as a rendering of the prompt. `bei-verb` here means a bare verb
 * or a missing result; a truly objectless verb such as 睡觉 has no base that
 * could yield a grammatical 把/被 answer, so it cannot appear in this format.
 *
 * Pure and deterministic: no Math.random, no clock, no filesystem. Seeded
 * generation shuffles which of the same fifteen items comes first and where the
 * grammatical option sits, so a retry is not the same test twice.
 */

import type { HskBand } from "@/content/schema";

import type { BeiConstruction, BeiFailureMode } from "./bei-grade";

export interface BeiOption {
  zh: string;
  /** null on the one grammatical rendering; otherwise the failure it exhibits. */
  failure: BeiFailureMode | null;
  /** Why this rendering fails, or why it is the one that works. */
  reason: string;
}

export interface BeiItem {
  /** Stable; safe as a React key and as the practice-log exercise id. */
  id: string;
  band: HskBand;
  /** Which construction the grammatical rendering uses. */
  construction: BeiConstruction;
  /** The ordinary SVO or topic-comment prompt, never a 把/被 sentence. */
  base: string;
  /** The English gloss of `base`, not of the rendering. */
  gloss: string;
  /** Four unique renderings; `answerIndex` marks the grammatical one. */
  options: BeiOption[];
  answerIndex: number;
  /** The grammatical rendering, repeated so the drill need not search options. */
  answer: string;
  /** Why the grammatical one is right and when it is preferred. */
  why: string;
  source: "corpus" | "authored";
  /** null for authored items. */
  sourcePointId: string | null;
  sourceExampleIndex: number | null;
}

interface BeiItemSource extends Omit<BeiItem, "options" | "answerIndex" | "answer"> {
  /**
   * Authored order: the grammatical option is always first. Generation shuffles
   * it, so option position is not a clue.
   */
  options: readonly [BeiOption, BeiOption, BeiOption, BeiOption];
}

/**
 * The bank. Fifteen items is the milestone's number, not a sample of a larger
 * bank: every item is in every set, only the order changes.
 */
const BANK: readonly BeiItemSource[] = [
  // ------------------------------------------------------------- corpus ---
  {
    id: "bei.01",
    band: 4,
    construction: "ba",
    base: "我忘了银行卡密码。",
    gloss: "I forgot my bank card password.",
    why:
      "把 is preferred here because the password is old information and the sentence reports what became of it. The plain SVO 我忘了银行卡密码 is also correct, but it ends on the object instead of on the result.",
    source: "corpus",
    sourcePointId: "g300",
    sourceExampleIndex: 0,
    options: [
      {
        zh: "我把银行卡密码忘了。",
        failure: null,
        reason:
          "把 fronts the definite object 银行卡密码, and 了 closes the verb on a completed endpoint.",
      },
      {
        zh: "我忘把银行卡密码了。",
        failure: "marker-order",
        reason:
          "把 must come before the object it fronts, right after the subject; after 忘 it has no verb of its own.",
      },
      {
        zh: "我把银行卡密码忘。",
        failure: "bare-verb",
        reason: "忘 needs an endpoint. 了 is that endpoint; 把 does not supply one.",
      },
      {
        zh: "银行卡密码把我忘了。",
        failure: "roles-swapped",
        reason:
          "That makes the password the one doing the forgetting. The doer must stay in subject position, before 把.",
      },
    ],
  },
  {
    id: "bei.02",
    band: 3,
    construction: "ba",
    base: "我已经准备好晚饭了。",
    gloss: "I have already prepared dinner.",
    why:
      "把 is preferred when the result, not the action, is the news: fronting 晚饭 leaves 准备好了 at the end. 已经 stays in the adverb slot before 把.",
    source: "corpus",
    sourcePointId: "g217",
    sourceExampleIndex: 0,
    options: [
      {
        zh: "我已经把晚饭准备好了。",
        failure: null,
        reason:
          "把 follows the adverb 已经 and fronts 晚饭, so the result complement 好 can end the sentence.",
      },
      {
        zh: "我把已经晚饭准备好了。",
        failure: "marker-order",
        reason: "已经 is an adverb and precedes 把; 把 cannot split it from the object.",
      },
      {
        zh: "我已经把晚饭准备。",
        failure: "bare-verb",
        reason:
          "准备 with no 好 reports an action, not a result; 把 needs the verb phrase to reach an endpoint.",
      },
      {
        zh: "晚饭已经把我准备好了。",
        failure: "roles-swapped",
        reason:
          "Dinner cannot prepare me. 把 keeps the preparer as subject and the prepared thing after it.",
      },
    ],
  },
  {
    id: "bei.03",
    band: 3,
    construction: "ba",
    base: "我们送礼物给老师了。",
    gloss: "We gave the gift to the teacher.",
    why:
      "把 is preferred when the gift is the topic and the recipient is the new information: 把 fronts 礼物 and leaves 送给老师 at the end. The double-object order 送老师礼物 is also possible, but it puts the recipient first.",
    source: "corpus",
    sourcePointId: "g216",
    sourceExampleIndex: 0,
    options: [
      {
        zh: "我们把礼物送给老师了。",
        failure: null,
        reason:
          "把 fronts the thing given; 送给 keeps the recipient after the verb, where it belongs.",
      },
      {
        zh: "我们送把礼物给老师了。",
        failure: "marker-order",
        reason: "把 precedes the verb, not follows it; placed after 送 it cannot govern 礼物.",
      },
      {
        zh: "我们把礼物送老师了。",
        failure: "missing-complement",
        reason: "送 needs 给 to introduce the recipient. Without it, the gift has no destination.",
      },
      {
        zh: "礼物把我们送给老师了。",
        failure: "roles-swapped",
        reason: "The gift is what was given; this says we were the gift.",
      },
    ],
  },
  {
    id: "bei.04",
    band: 4,
    construction: "ba",
    base: "请带走垃圾，关好门窗。",
    gloss: "Please take the trash away and shut the doors and windows.",
    why:
      "An imperative prefers 把 when the objects are definite and each verb has a result (走, 好). The official example uses 将, the formal written equivalent of 把, inside a fuller sentence that also says 离开教室时.",
    source: "corpus",
    sourcePointId: "g259",
    sourceExampleIndex: 0,
    options: [
      {
        zh: "请把垃圾带走，把门窗关好。",
        failure: null,
        reason:
          "Two 把 phrases, each with its result complement: 走 for 带 and 好 for 关.",
      },
      {
        zh: "请带走把垃圾，把门窗关好。",
        failure: "marker-order",
        reason: "把 must precede the verb it governs; after 带走 it is stranded.",
      },
      {
        zh: "请把垃圾带，把门窗关好。",
        failure: "bare-verb",
        reason: "带 alone has no endpoint; 走 is the result that makes it a complete predicate.",
      },
      {
        zh: "请把垃圾带走，把门窗关。",
        failure: "missing-complement",
        reason: "关 alone is the action; 好 is the result the instruction asks for.",
      },
    ],
  },
  {
    id: "bei.05",
    band: 4,
    construction: "ba",
    base: "同学们读了两遍课文。",
    gloss: "The students read the text twice.",
    why:
      "把 is preferred when the text is known and the count is the point: fronting 课文 lets 两遍 close the sentence. The plain SVO is correct but ends on the text.",
    source: "corpus",
    sourcePointId: "g301",
    sourceExampleIndex: 1,
    options: [
      {
        zh: "同学们把课文读了两遍。",
        failure: null,
        reason:
          "把 fronts 课文 and the frequency complement 两遍 gives the verb its endpoint.",
      },
      {
        zh: "同学们读把课文两遍了。",
        failure: "marker-order",
        reason: "把 precedes the verb; after 读 the object 课文 has already been passed.",
      },
      {
        zh: "同学们把课文读。",
        failure: "bare-verb",
        reason: "读 with nothing after it has no endpoint; 两遍 is what completes it.",
      },
      {
        zh: "课文把同学们读了两遍。",
        failure: "roles-swapped",
        reason: "The text was read, not the reader; the doer belongs before 把.",
      },
    ],
  },
  {
    id: "bei.06",
    band: 4,
    construction: "ba",
    base: "他丢了新买的手机。",
    gloss: "He lost the phone he had just bought.",
    why:
      "把 is preferred when the phone is the topic and the loss is the news. The plain SVO is grammatical, but 把 puts the affected object first and the completed loss last.",
    source: "corpus",
    sourcePointId: "g300",
    sourceExampleIndex: 1,
    options: [
      {
        zh: "他把新买的手机丢了。",
        failure: null,
        reason: "把 fronts the definite object 新买的手机, and 了 reports the completed loss.",
      },
      {
        zh: "他丢把新买的手机了。",
        failure: "marker-order",
        reason: "把 belongs before the object; after 丢 it sits inside the predicate and fronts nothing.",
      },
      {
        zh: "他把新买的手机丢。",
        failure: "bare-verb",
        reason: "丢 without 了 or a complement has no endpoint, so there is no result to report.",
      },
      {
        zh: "新买的手机把他丢了。",
        failure: "roles-swapped",
        reason: "The phone cannot lose him; 把 keeps the loser in subject position.",
      },
    ],
  },
  {
    id: "bei.07",
    band: 3,
    construction: "ba",
    base: "我们搬桌子到教室外边了。",
    gloss: "We moved the table outside the classroom.",
    why:
      "把 is preferred when the destination is new information: fronting 桌子 lets 到教室外边 close the sentence. The plain SVO is possible but awkward with a bare place phrase; 到 is what turns the place into an endpoint.",
    source: "corpus",
    sourcePointId: "g215",
    sourceExampleIndex: 1,
    options: [
      {
        zh: "我们把桌子搬到教室外边了。",
        failure: null,
        reason: "把 fronts 桌子 and 到 + place completes the movement as an endpoint.",
      },
      {
        zh: "我们搬把桌子到教室外边了。",
        failure: "marker-order",
        reason: "把 must precede 搬; after the verb it cannot front the object.",
      },
      {
        zh: "我们把桌子搬教室外边了。",
        failure: "missing-complement",
        reason:
          "搬 cannot take 教室外边 directly; 到 is the complement that turns it into a destination.",
      },
      {
        zh: "桌子把我们搬到教室外边了。",
        failure: "roles-swapped",
        reason: "We moved the table, not the reverse; the mover stays before 把.",
      },
    ],
  },
  {
    id: "bei.08",
    band: 3,
    construction: "bei",
    base: "朋友借走了我的词典。",
    gloss: "A friend borrowed my dictionary and took it away.",
    why:
      "被 is preferred when the affected object is the topic: front 我的词典 and put the doer after 被. The passive still needs an endpoint, which is 走 plus 了.",
    source: "corpus",
    sourcePointId: "g218",
    sourceExampleIndex: 0,
    options: [
      {
        zh: "我的词典被朋友借走了。",
        failure: null,
        reason:
          "被 follows the promoted object and introduces the doer; 走 and 了 give the passive its endpoint.",
      },
      {
        zh: "朋友被我的词典借走了。",
        failure: "roles-swapped",
        reason: "The friend did the borrowing; this says the dictionary borrowed the friend.",
      },
      {
        zh: "我的词典被朋友借。",
        failure: "bei-verb",
        reason: "被 cannot take a bare verb. 走 and 了 are what make the passive complete.",
      },
      {
        zh: "我的词典被借走了朋友。",
        failure: "marker-order",
        reason:
          "被 must be followed immediately by its doer, before the verb; after the result 朋友 has no slot.",
      },
    ],
  },
  {
    id: "bei.09",
    band: 3,
    construction: "bei",
    base: "谁吃了冰箱里的水果？",
    gloss: "Who ate the fruit in the fridge?",
    why:
      "被 is preferred when the fruit is the topic and the doer is the question word: front the fruit, then 被谁. The plain question 谁吃了… is also correct, but 被 answers \"what happened to the fruit?\"",
    source: "corpus",
    sourcePointId: "g218",
    sourceExampleIndex: 1,
    options: [
      {
        zh: "冰箱里的水果被谁吃了？",
        failure: null,
        reason:
          "The affected topic comes first, 被谁 supplies the unknown doer, and 了 marks the completed eating.",
      },
      {
        zh: "谁被冰箱里的水果吃了？",
        failure: "roles-swapped",
        reason: "谁 is the eater; this makes 谁 the thing eaten.",
      },
      {
        zh: "冰箱里的水果被谁吃。",
        failure: "bei-verb",
        reason: "被 needs a result or aspect; 了 is what tells us the fruit is already gone.",
      },
      {
        zh: "冰箱里的水果吃被谁了？",
        failure: "marker-order",
        reason: "被 must precede the verb, not follow it; 吃被谁 has no grammatical structure.",
      },
    ],
  },
  {
    id: "bei.10",
    band: 3,
    construction: "bei",
    base: "医生送病人到医院了。",
    gloss: "The doctor took the patient to the hospital.",
    why:
      "被 is preferred when the patient is the topic and the doer is obvious enough to omit, as the official example does. The passive keeps 到 + place and marks the change with 已经…了.",
    source: "corpus",
    sourcePointId: "g219",
    sourceExampleIndex: 1,
    options: [
      {
        zh: "病人已经被送到医院了。",
        failure: null,
        reason:
          "The patient is promoted, the doer is left out, and 已经…了 plus 到 + place report the completed change.",
      },
      {
        zh: "病人被送。",
        failure: "bei-verb",
        reason: "被 cannot stand with a bare verb; this passive has no result and no endpoint.",
      },
      {
        zh: "病人送被到医院了。",
        failure: "marker-order",
        reason: "被 must precede the verb; inside 送到 it splits the verb from its complement.",
      },
      {
        zh: "医院被病人送到医生了。",
        failure: "roles-swapped",
        reason: "The patient was sent, not the hospital; the promoted object must be the thing affected.",
      },
    ],
  },

  // ----------------------------------------------------------- authored ---
  {
    id: "bei.11",
    band: 3,
    construction: "bei",
    base: "风吹开了门。",
    gloss: "The wind blew the door open.",
    why:
      "被 is preferred because the door, not the wind, is what the sentence is about. 开 is the result that licenses the passive; without it 吹 is only an action.",
    source: "authored",
    sourcePointId: null,
    sourceExampleIndex: null,
    options: [
      {
        zh: "门被风吹开了。",
        failure: null,
        reason: "被 promotes 门, keeps the wind as the doer, and 开 gives 吹 its result.",
      },
      {
        zh: "风被门吹开了。",
        failure: "roles-swapped",
        reason: "The wind opened the door; this makes the door the opener.",
      },
      {
        zh: "门被风吹。",
        failure: "bei-verb",
        reason: "吹 alone leaves the door unopened; 被 needs the result 开.",
      },
      {
        zh: "门吹开被风了。",
        failure: "marker-order",
        reason:
          "被 and its doer must precede the verb; after the result there is nothing left for 被 to introduce.",
      },
    ],
  },
  {
    id: "bei.12",
    band: 3,
    construction: "bei",
    base: "弟弟打碎了那个杯子。",
    gloss: "My younger brother smashed that cup.",
    why:
      "被 is preferred when the cup is the topic and the brother is the news. 碎 is the result complement that makes 打碎 a complete predicate.",
    source: "authored",
    sourcePointId: null,
    sourceExampleIndex: null,
    options: [
      {
        zh: "那个杯子被弟弟打碎了。",
        failure: null,
        reason: "被 fronts the affected cup, the doer follows 被, and 碎 + 了 completes the change.",
      },
      {
        zh: "弟弟被那个杯子打碎了。",
        failure: "roles-swapped",
        reason: "The brother did the smashing; this says the cup smashed him.",
      },
      {
        zh: "那个杯子被弟弟打碎。",
        failure: "bei-verb",
        reason:
          "打碎 needs 了 to mark the completed change; a bare result leaves the passive unfinished.",
      },
      {
        zh: "那个杯子打碎了被弟弟。",
        failure: "marker-order",
        reason: "被 must introduce the doer before the verb, not trail the predicate.",
      },
    ],
  },
  {
    id: "bei.13",
    band: 3,
    construction: "bei",
    base: "雨淋湿了我的衣服。",
    gloss: "The rain soaked my clothes.",
    why:
      "被 is preferred when the clothes are the topic and the rain is the cause. 湿 is the result complement that completes 淋.",
    source: "authored",
    sourcePointId: null,
    sourceExampleIndex: null,
    options: [
      {
        zh: "我的衣服被雨淋湿了。",
        failure: null,
        reason: "被 promotes my clothes, the rain stays as the doer, and 湿 completes 淋.",
      },
      {
        zh: "雨被我的衣服淋湿了。",
        failure: "roles-swapped",
        reason: "The rain soaked the clothes, not the other way round.",
      },
      {
        zh: "我的衣服被雨淋。",
        failure: "bei-verb",
        reason: "淋 alone means \"get rained on\"; 湿 is the result the passive reports.",
      },
      {
        zh: "我的衣服淋被雨湿了。",
        failure: "marker-order",
        reason:
          "被 and its doer belong before the verb; splitting 淋湿 around 被 destroys the complement.",
      },
    ],
  },
  {
    id: "bei.14",
    band: 4,
    construction: "bei",
    base: "服务员端来了两杯茶。",
    gloss: "The waiter brought over two cups of tea.",
    why:
      "被 is preferred when the tea is the topic and the waiter is secondary. 来 is the directional complement that gives 端 an endpoint.",
    source: "authored",
    sourcePointId: null,
    sourceExampleIndex: null,
    options: [
      {
        zh: "两杯茶被服务员端来了。",
        failure: null,
        reason: "被 fronts the tea, the waiter follows as the doer, and 来 completes 端.",
      },
      {
        zh: "服务员被两杯茶端来了。",
        failure: "roles-swapped",
        reason: "The waiter carried the tea; this makes the tea the carrier.",
      },
      {
        zh: "两杯茶被服务员端。",
        failure: "bei-verb",
        reason: "端 without 来 has no direction or endpoint; 被 needs the complement.",
      },
      {
        zh: "两杯茶端来了被服务员。",
        failure: "marker-order",
        reason: "被 must precede the verb with its doer; at the end it has no verb to attach to.",
      },
    ],
  },
  {
    id: "bei.15",
    band: 3,
    construction: "ba",
    base: "我洗好了那件衣服。",
    gloss: "I finished washing that shirt.",
    why:
      "把 is preferred when the shirt is known and the result is the point: fronting it lets 洗好了 close the sentence. The plain SVO is also correct, but 把 keeps the result in focus.",
    source: "authored",
    sourcePointId: null,
    sourceExampleIndex: null,
    options: [
      {
        zh: "我把那件衣服洗好了。",
        failure: null,
        reason: "把 fronts the definite object and 好 marks the result of 洗.",
      },
      {
        zh: "我洗把那件衣服好了。",
        failure: "marker-order",
        reason: "把 must precede the verb; after 洗 it cannot front the shirt.",
      },
      {
        zh: "我把那件衣服洗。",
        failure: "bare-verb",
        reason: "洗 without 好 or 了 has no endpoint; 把 cannot supply one.",
      },
      {
        zh: "那件衣服把我洗好了。",
        failure: "roles-swapped",
        reason: "The shirt cannot wash me; the washer stays in subject position.",
      },
    ],
  },
];

export const BEI_ITEM_COUNT = BANK.length;

// --- deterministic order ------------------------------------------------------

type Rng = () => number;

/**
 * Mulberry32, the same tiny generator `grammar.ts` uses. It is copied rather
 * than imported: `grammar.ts` also reads the generated packs and the word list,
 * and a seed helper should not drag that into a module whose whole job is a
 * fixed bank.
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
    const swap = out[i];
    out[i] = out[j];
    out[j] = swap;
  }
  return out;
}

function materialize(source: BeiItemSource, options: BeiOption[]): BeiItem {
  // The bank authors the grammatical option first; the test asserts that it is
  // the only one with a null failure, so finding it here is unambiguous.
  const answerIndex = options.findIndex((option) => option.failure === null);
  return {
    ...source,
    options,
    answerIndex,
    answer: answerIndex >= 0 ? options[answerIndex].zh : "",
  };
}

export interface BeiGenerateOptions {
  /** Same seed, same order. Defaults to 1 so an unparameterised page is stable. */
  seed?: number;
}

/**
 * The fifteen items in seeded order.
 *
 * Both the item order and the option order are shuffled, because a fixed
 * "correct answer is A" pattern would let a learner pass without reading the
 * sentence. The seed only changes presentation; the set of items does not.
 */
export function generateBeiItems(options: BeiGenerateOptions = {}): BeiItem[] {
  const rng = makeRng(options.seed ?? 1);
  return shuffle(BANK, rng).map((source) => materialize(source, shuffle(source.options, rng)));
}
