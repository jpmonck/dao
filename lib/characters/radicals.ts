/**
 * Radical canonicalisation, shared by the build script and the runtime so a
 * link, a filter and the generated index all name a radical the same way.
 *
 * The sources disagree: the HSK spine stores some radicals in their traditional
 * form (言, 糸, 艸), Unihan stores the Kangxi radical, and the characters
 * themselves draw a variant (讠, 纟, 艹, 氵). Left alone, one radical splits into
 * two labels in the browse filter (艹 430 and 艸 89) and links stop matching.
 */

/** Drawn form -> the Kangxi radical it is a variant of. */
export const RADICAL_VARIANTS: Record<string, string[]> = {
  水: ["氵", "氺"],
  人: ["亻", "𠆢"],
  言: ["讠", "訁"],
  手: ["扌"],
  心: ["忄", "㣺"],
  火: ["灬"],
  刀: ["刂"],
  犬: ["犭"],
  示: ["礻"],
  衣: ["衤"],
  食: ["饣"],
  糸: ["纟", "糹"],
  金: ["钅"],
  艸: ["艹", "草"],
  辵: ["辶", "⻌"],
  阜: ["阝", "⻖"],
  邑: ["阝", "⻏"],
  网: ["罒"],
  肉: ["月"],
  玉: ["王"],
  竹: ["⺮"],
};

const BASE_OF: Record<string, string> = (() => {
  const out: Record<string, string> = {};
  for (const [base, variants] of Object.entries(RADICAL_VARIANTS)) {
    out[base] = base;
    for (const variant of variants) out[variant] = base;
  }
  // Drawn forms that are also their own radical but are shorthand on screen.
  Object.assign(out, { 讠: "言", 钅: "金", 纟: "糸", 艹: "艸", 辶: "辵", 饣: "食", 礻: "示", 衤: "衣" });
  return out;
})();

/** Traditional/compatibility form -> the simplified radical learners see. */
const SIMPLIFY: Record<string, string> = {
  艸: "艹",
  言: "讠",
  金: "钅",
  糸: "纟",
  食: "饣",
  示: "礻",
  衣: "衤",
  辵: "辶",
  戶: "户",
  靑: "青",
  見: "见",
  貝: "贝",
  車: "车",
  長: "长",
  門: "门",
  韋: "韦",
  頁: "页",
  風: "风",
  飛: "飞",
  馬: "马",
  魚: "鱼",
  鳥: "鸟",
  鹵: "卤",
  麥: "麦",
  黃: "黄",
  黽: "黾",
  齊: "齐",
  齒: "齿",
  龍: "龙",
  龜: "龟",
};

/**
 * Fold any spelling of a radical to one label. Idempotent, so it is safe to run
 * on values that are already canonical and on user-supplied query strings.
 */
export function canonicalRadical(value: string | null | undefined): string | null {
  if (!value) return null;
  const base = BASE_OF[value] ?? value;
  return SIMPLIFY[base] ?? base;
}

/**
 * The Kangxi radical a drawn component stands for, e.g. 氵 -> 水. Used to look up
 * a sensible gloss for a bare radical, whose own dictionary entry only describes
 * the radical.
 */
export function radicalBase(value: string | null | undefined): string | null {
  if (!value) return null;
  return BASE_OF[value] ?? value;
}

/**
 * Bare radical forms -> the character whose own meaning represents them. These
 * forms are not words: 艹 has no gloss of its own, its dictionary entry just says
 * "grass radical", and pinyin-pro even reads it as ǎo. Teaching the component
 * means teaching 草 "grass", so that is what we show.
 *
 * Characters that are both a radical and an ordinary word (王 "king" / jade,
 * 月 "moon" / flesh) are deliberately absent: replacing their reading would be
 * wrong far more often than right.
 */
export const RADICAL_MEANING: Record<string, string> = {
  艹: "草",
  艸: "草",
  氵: "水",
  氺: "水",
  讠: "言",
  訁: "言",
  钅: "金",
  纟: "丝",
  糹: "丝",
  衤: "衣",
  饣: "食",
  礻: "示",
  辶: "走",
  "⻌": "走",
  忄: "心",
  "㣺": "心",
  扌: "手",
  犭: "犬",
  刂: "刀",
  灬: "火",
  亻: "人",
  "𠆢": "人",
  罒: "网",
  "⺮": "竹",
};
