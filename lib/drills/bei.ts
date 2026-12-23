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
      "把 is natural here because the password is already known and the sentence is about what happened to it. The plain 我忘了银行卡密码 is also correct, but 把 puts the result at the end.",
    source: "corpus",
    sourcePointId: "g300",
    sourceExampleIndex: 0,
    options: [
      {
        zh: "我把银行卡密码忘了。",
        failure: null,
        reason:
          "把 puts the known thing 银行卡密码 before the verb, and 了 shows the forgetting is complete.",
      },
      {
        zh: "我忘把银行卡密码了。",
        failure: "marker-order",
        reason:
          "把 must come before the thing it moves, right after the person doing the action. After 忘 it has no verb to work with.",
      },
      {
        zh: "我把银行卡密码忘。",
        failure: "bare-verb",
        reason: "忘 needs an ending to show the result is complete. 了 does that; 把 does not.",
      },
      {
        zh: "银行卡密码把我忘了。",
        failure: "roles-swapped",
        reason:
          "That would make the password the one doing the forgetting. The person who forgets stays first, before 把.",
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
      "把 is preferred when the result, not the action, is the news: putting 晚饭 before the verb leaves 准备好了 at the end. 已经 stays before 把.",
    source: "corpus",
    sourcePointId: "g217",
    sourceExampleIndex: 0,
    options: [
      {
        zh: "我已经把晚饭准备好了。",
        failure: null,
        reason:
          "把 comes after 已经 and puts 晚饭 before the verb, so the result 好 can end the sentence.",
      },
      {
        zh: "我把已经晚饭准备好了。",
        failure: "marker-order",
        reason: "已经 comes before 把; putting 把 between them breaks the order.",
      },
      {
        zh: "我已经把晚饭准备。",
        failure: "bare-verb",
        reason:
          "准备 without 好 reports an action, not a result; 把 needs the phrase to reach an endpoint.",
      },
      {
        zh: "晚饭已经把我准备好了。",
        failure: "roles-swapped",
        reason:
          "Dinner cannot prepare me. 把 keeps the person preparing first and the thing prepared after 把.",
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
      "把 is preferred when the gift is known and the teacher is the new information: 把 puts 礼物 first and leaves 送给老师 at the end. 送老师礼物 is also possible, but it puts the teacher first.",
    source: "corpus",
    sourcePointId: "g216",
    sourceExampleIndex: 0,
    options: [
      {
        zh: "我们把礼物送给老师了。",
        failure: null,
        reason:
          "把 moves the thing given to the front; 送给 keeps the person receiving it after the verb.",
      },
      {
        zh: "我们送把礼物给老师了。",
        failure: "marker-order",
        reason: "把 comes before the verb, not after it. After 送 it cannot move 礼物.",
      },
      {
        zh: "我们把礼物送老师了。",
        failure: "missing-complement",
        reason: "送 needs 给 to show who receives it. Without it, the gift has no destination.",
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
      "In a request like this, 把 is preferred when the objects are known and each verb has a result (走, 好). The official example uses 将, the formal written form of 把, in a longer sentence that also says 离开教室时.",
    source: "corpus",
    sourcePointId: "g259",
    sourceExampleIndex: 0,
    options: [
      {
        zh: "请把垃圾带走，把门窗关好。",
        failure: null,
        reason:
          "Two 把 phrases, each with its result ending: 走 for 带 and 好 for 关.",
      },
      {
        zh: "请带走把垃圾，把门窗关好。",
        failure: "marker-order",
        reason: "把 must come before the verb it works with; after 带走 there is nothing left for it to move.",
      },
      {
        zh: "请把垃圾带，把门窗关好。",
        failure: "bare-verb",
        reason: "带 on its own has no endpoint; 走 is the result that completes the action.",
      },
      {
        zh: "请把垃圾带走，把门窗关。",
        failure: "missing-complement",
        reason: "关 on its own is the action; 好 is the result the instruction asks for.",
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
      "把 is preferred when the text is known and the number of times is the point: putting 课文 first lets 两遍 end the sentence. The plain order is correct but ends on the text.",
    source: "corpus",
    sourcePointId: "g301",
    sourceExampleIndex: 1,
    options: [
      {
        zh: "同学们把课文读了两遍。",
        failure: null,
        reason:
          "把 puts 课文 first, and 两遍 gives the verb a natural ending.",
      },
      {
        zh: "同学们读把课文两遍了。",
        failure: "marker-order",
        reason: "把 comes before the verb; after 读 it is too late to move 课文.",
      },
      {
        zh: "同学们把课文读。",
        failure: "bare-verb",
        reason: "读 with nothing after it has no endpoint; 两遍 is what completes it.",
      },
      {
        zh: "课文把同学们读了两遍。",
        failure: "roles-swapped",
        reason: "The text was read, not the readers; the people reading belong before 把.",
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
      "把 is preferred when the phone is the known thing and the loss is the news. The plain order is grammatical, but 把 puts the affected phone first and the finished loss last.",
    source: "corpus",
    sourcePointId: "g300",
    sourceExampleIndex: 1,
    options: [
      {
        zh: "他把新买的手机丢了。",
        failure: null,
        reason: "把 puts the known phone 新买的手机 before the verb, and 了 shows the loss is complete.",
      },
      {
        zh: "他丢把新买的手机了。",
        failure: "marker-order",
        reason: "把 belongs before the thing it moves; after 丢 it has no verb to work with.",
      },
      {
        zh: "他把新买的手机丢。",
        failure: "bare-verb",
        reason: "丢 without 了 or an ending has no endpoint, so there is no result to report.",
      },
      {
        zh: "新买的手机把他丢了。",
        failure: "roles-swapped",
        reason: "The phone cannot lose him; 把 keeps the person who lost it first.",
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
      "把 is preferred when the destination is new information: putting 桌子 first lets 到教室外边 end the sentence. The plain order is possible but awkward here; 到 turns the place into an endpoint.",
    source: "corpus",
    sourcePointId: "g215",
    sourceExampleIndex: 1,
    options: [
      {
        zh: "我们把桌子搬到教室外边了。",
        failure: null,
        reason: "把 puts 桌子 first, and 到 + place completes the movement as an endpoint.",
      },
      {
        zh: "我们搬把桌子到教室外边了。",
        failure: "marker-order",
        reason: "把 must come before 搬; after the verb it cannot move the table.",
      },
      {
        zh: "我们把桌子搬教室外边了。",
        failure: "missing-complement",
        reason:
          "搬 cannot take 教室外边 directly; 到 is the ending that turns it into a destination.",
      },
      {
        zh: "桌子把我们搬到教室外边了。",
        failure: "roles-swapped",
        reason: "We moved the table, not the other way round; the mover stays before 把.",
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
      "被 is preferred when the thing affected is the topic: put 我的词典 first and the doer after 被. The passive still needs an endpoint, which is 走 plus 了.",
    source: "corpus",
    sourcePointId: "g218",
    sourceExampleIndex: 0,
    options: [
      {
        zh: "我的词典被朋友借走了。",
        failure: null,
        reason:
          "被 follows the thing moved to the front and introduces who did it; 走 and 了 give the sentence its endpoint.",
      },
      {
        zh: "朋友被我的词典借走了。",
        failure: "roles-swapped",
        reason: "The friend did the borrowing; this says the dictionary borrowed the friend.",
      },
      {
        zh: "我的词典被朋友借。",
        failure: "bei-verb",
        reason: "被 cannot take a verb with nothing after it. 走 and 了 are what make the passive complete.",
      },
      {
        zh: "我的词典被借走了朋友。",
        failure: "marker-order",
        reason:
          "被 must be followed right away by who did it, before the verb; after 走 the person has nowhere to go.",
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
      "被 is preferred when the fruit is the topic and the doer is the question word: put the fruit first, then 被谁. The plain question 谁吃了… is also correct, but 被 answers 'what happened to the fruit?'",
    source: "corpus",
    sourcePointId: "g218",
    sourceExampleIndex: 1,
    options: [
      {
        zh: "冰箱里的水果被谁吃了？",
        failure: null,
        reason:
          "The fruit comes first, 被谁 asks who did it, and 了 shows the eating is done.",
      },
      {
        zh: "谁被冰箱里的水果吃了？",
        failure: "roles-swapped",
        reason: "谁 is the eater; this makes 谁 the thing eaten.",
      },
      {
        zh: "冰箱里的水果被谁吃。",
        failure: "bei-verb",
        reason: "被 needs a result or ending; 了 shows the fruit is already gone.",
      },
      {
        zh: "冰箱里的水果吃被谁了？",
        failure: "marker-order",
        reason: "被 must come before the verb, not after it; 吃被谁 is not a valid sentence.",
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
      "被 is preferred when the patient is the topic and the doer is obvious enough to leave out, as the official example does. The passive keeps 到 + place and shows the change with 已经…了.",
    source: "corpus",
    sourcePointId: "g219",
    sourceExampleIndex: 1,
    options: [
      {
        zh: "病人已经被送到医院了。",
        failure: null,
        reason:
          "The patient moves to the front, the doer is left out, and 已经…了 with 到 + place shows the change is complete.",
      },
      {
        zh: "病人被送。",
        failure: "bei-verb",
        reason: "被 cannot stand with a verb that has nothing after it; this passive has no result and no endpoint.",
      },
      {
        zh: "病人送被到医院了。",
        failure: "marker-order",
        reason: "被 must come before the verb; inside 送到 it separates the verb from its ending.",
      },
      {
        zh: "医院被病人送到医生了。",
        failure: "roles-swapped",
        reason: "The patient was sent, not the hospital; the thing moved to the front must be the one affected.",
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
      "被 is preferred because the door, not the wind, is what the sentence is about. 开 is the result that makes the passive work; without it 吹 is only an action.",
    source: "authored",
    sourcePointId: null,
    sourceExampleIndex: null,
    options: [
      {
        zh: "门被风吹开了。",
        failure: null,
        reason: "被 moves 门 to the front, keeps the wind as the doer, and 开 gives 吹 its result.",
      },
      {
        zh: "风被门吹开了。",
        failure: "roles-swapped",
        reason: "The wind opened the door; this makes the door the opener.",
      },
      {
        zh: "门被风吹。",
        failure: "bei-verb",
        reason: "吹 on its own leaves the door unopened; 被 needs the result 开.",
      },
      {
        zh: "门吹开被风了。",
        failure: "marker-order",
        reason:
          "被 and who did it must come before the verb; after the result there is nothing for 被 to introduce.",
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
      "被 is preferred when the cup is the topic and the brother is the news. 碎 is the result ending that makes 打碎 a complete phrase.",
    source: "authored",
    sourcePointId: null,
    sourceExampleIndex: null,
    options: [
      {
        zh: "那个杯子被弟弟打碎了。",
        failure: null,
        reason: "被 moves the affected cup to the front, the doer follows 被, and 碎 + 了 completes the change.",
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
          "打碎 needs 了 to show the change is complete; a bare result leaves the passive unfinished.",
      },
      {
        zh: "那个杯子打碎了被弟弟。",
        failure: "marker-order",
        reason: "被 must introduce who did it before the verb, not trail behind the verb.",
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
      "被 is preferred when the clothes are the topic and the rain is the cause. 湿 is the result ending that completes 淋.",
    source: "authored",
    sourcePointId: null,
    sourceExampleIndex: null,
    options: [
      {
        zh: "我的衣服被雨淋湿了。",
        failure: null,
        reason: "被 moves my clothes to the front, the rain stays as the doer, and 湿 completes 淋.",
      },
      {
        zh: "雨被我的衣服淋湿了。",
        failure: "roles-swapped",
        reason: "The rain soaked the clothes, not the other way round.",
      },
      {
        zh: "我的衣服被雨淋。",
        failure: "bei-verb",
        reason: "淋 alone means 'get rained on'; 湿 is the result the passive reports.",
      },
      {
        zh: "我的衣服淋被雨湿了。",
        failure: "marker-order",
        reason:
          "被 and who did it belong before the verb; splitting 淋湿 around 被 breaks the ending apart.",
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
      "被 is preferred when the tea is the topic and the waiter is secondary. 来 is the direction ending that gives 端 an endpoint.",
    source: "authored",
    sourcePointId: null,
    sourceExampleIndex: null,
    options: [
      {
        zh: "两杯茶被服务员端来了。",
        failure: null,
        reason: "被 moves the tea to the front, the waiter follows as the doer, and 来 completes 端.",
      },
      {
        zh: "服务员被两杯茶端来了。",
        failure: "roles-swapped",
        reason: "The waiter carried the tea; this makes the tea the carrier.",
      },
      {
        zh: "两杯茶被服务员端。",
        failure: "bei-verb",
        reason: "端 without 来 has no direction or endpoint; 被 needs that ending.",
      },
      {
        zh: "两杯茶端来了被服务员。",
        failure: "marker-order",
        reason: "被 must come before the verb together with who did it; at the end it has no verb to attach to.",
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
      "把 is preferred when the shirt is known and the result is the point: putting it first lets 洗好了 end the sentence. The plain order is also correct, but 把 keeps the result in focus.",
    source: "authored",
    sourcePointId: null,
    sourceExampleIndex: null,
    options: [
      {
        zh: "我把那件衣服洗好了。",
        failure: null,
        reason: "把 puts the known shirt before the verb, and 好 shows the result of 洗.",
      },
      {
        zh: "我洗把那件衣服好了。",
        failure: "marker-order",
        reason: "把 must come before the verb; after 洗 it cannot move the shirt.",
      },
      {
        zh: "我把那件衣服洗。",
        failure: "bare-verb",
        reason: "洗 without 好 or 了 has no endpoint; 把 cannot supply one.",
      },
      {
        zh: "那件衣服把我洗好了。",
        failure: "roles-swapped",
        reason: "The shirt cannot wash me; the person washing stays first.",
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
