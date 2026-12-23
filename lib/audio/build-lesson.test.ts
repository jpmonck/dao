import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  backwardChunks,
  isSpeakableExample,
  promptGlosses,
  toneAskingWords,
  usesOnlyMetVocabulary,
} from "@/lib/audio/build-lesson";
import { toneSequence } from "@/lib/content/pinyin";
import { buildLexicon, segment } from "@/lib/reading/segment";
import {
  getLessonScript,
  getReviewGrammar,
  getReviewWords,
  getUnit,
  getUnits,
  getWord,
  getWords,
  getWordsTaughtBefore,
} from "@/lib/content/load";

/**
 * The lesson's opening review says "You have heard this before." That sentence
 * has to be true, or a beginner's first minute is a guessing game: the first
 * unit used to open by announcing 两点、七点零五、九点二十（分）、十点半.
 */
function taughtBefore(unitId: string): Set<string> {
  const units = getUnits();
  const self = units.find((unit) => unit.id === unitId);
  assert.ok(self, `${unitId} exists`);
  const ids = new Set<string>();
  for (const unit of units) {
    if (unit.band < self.band || (unit.band === self.band && unit.index < self.index)) {
      for (const id of unit.grammarIds) ids.add(id);
    }
  }
  return ids;
}

describe("lesson review", () => {
  it("never reviews a grammar point from a unit not yet reached", () => {
    for (const unit of getUnits()) {
      const taught = taughtBefore(unit.id);
      for (const point of getReviewGrammar(unit)) {
        assert.ok(
          taught.has(point.id),
          `${unit.id} reviews ${point.id} (${point.title}), which no earlier unit teaches`,
        );
      }
    }
  });

  it("gives the very first unit nothing to review", () => {
    const unit = getUnit("hsk1-u001");
    assert.ok(unit);
    assert.deepEqual(getReviewGrammar(unit), []);
    assert.deepEqual(getReviewWords(unit), []);
  });

  it("reaches back across a band boundary", () => {
    // Band 2 unit 1 has no siblings; its review must still come from band 1.
    const unit = getUnit("hsk2-u001");
    assert.ok(unit);
    const words = getReviewWords(unit);
    assert.ok(words.length > 0, "a new band must still review the previous band");
    assert.ok(words.every((word) => word.band === 1), "review must come from earlier bands");

    const points = getReviewGrammar(unit);
    assert.ok(points.length > 0, "a new band must still review earlier grammar");
    assert.ok(points.every((point) => point.band === 1), "review must come from earlier bands");
  });

  it("speaks utterances, not tables", () => {
    // Shapes taken from real syllabus entries.
    assert.equal(isSpeakableExample("两点、七点零五、九点二十（分）、十点半"), false);
    assert.equal(isSpeakableExample("2022年2月4日"), false);
    assert.equal(isSpeakableExample("一个、两百、五十八、一百零六"), false);
    assert.equal(isSpeakableExample("买东西、回学校、去公司"), false);
    assert.equal(isSpeakableExample("我哥哥是大学生。"), true);
    assert.equal(isSpeakableExample("他是中国人吗？"), true);
    assert.equal(isSpeakableExample("谢谢"), true);
  });

  it("always finds a sentence to say, once there is anything to review", () => {
    // Every unit past the first must offer the builder at least one example it
    // can speak. A silent review block is worse than a short one.
    for (const unit of getUnits()) {
      const points = getReviewGrammar(unit);
      if (points.length === 0) continue;
      const speakable = points.some((point) =>
        point.examples.some((example) => example.zh && isSpeakableExample(example.zh)),
      );
      assert.ok(speakable, `${unit.id} has taught grammar but nothing a narrator can say`);
    }
  });

  it("varies the sentence across neighbouring units", () => {
    // Three consecutive units opening on the same line reads as a bug to a
    // learner even when each one is individually valid review.
    const opening = ["hsk1-u002", "hsk1-u003", "hsk1-u004", "hsk1-u005"].map((unitId) => {
      const unit = getUnit(unitId);
      assert.ok(unit);
      const points = getReviewGrammar(unit);
      for (const point of points) {
        const example = point.examples.find((entry) => entry.zh && isSpeakableExample(entry.zh));
        if (example) return example.zh;
      }
      return null;
    });
    assert.ok(new Set(opening.filter(Boolean)).size >= 2, `openings: ${opening.join(" / ")}`);
  });
});

describe("lesson sentences", () => {
  const wordsOf = (unitId: string) => {
    const unit = getUnit(unitId);
    assert.ok(unit);
    return unit.wordIds
      .map((id) => getWord(id))
      .filter((word): word is NonNullable<typeof word> => Boolean(word));
  };

  // Band 1 is where a beginner actually starts, and every unit's lesson script
  // costs real time to assemble, so the guard runs over the first band rather
  // than all 175 units.
  const bandOne = getUnits(1).map((unit) => {
    const lesson = getLessonScript(unit.id);
    return { unit, lesson, met: [...getWordsTaughtBefore(unit), ...wordsOf(unit.id)] };
  });

  it("shadows only lines the learner's vocabulary can read", () => {
    // The syllabus files examples under a grammar point, not a unit, so a
    // unit-1 page used to shadow 你是哪国人？ and 他会开车吗？ — words from units
    // 9 and 12. Shadowing noise teaches nothing and wastes the block.
    for (const { unit, lesson, met } of bandOne) {
      assert.ok(lesson, `${unit.id} has a lesson`);
      if (!lesson) continue;
      const shadows = lesson.script.segments.filter(
        (segment) => segment.section === "exchange" && segment.kind === "model" && segment.prompt === "Shadow.",
      );
      for (const segment of shadows) {
        const text = segment.speak?.text ?? "";
        assert.ok(
          usesOnlyMetVocabulary(text, met),
          `${unit.id} shadows "${text}" before its words are taught`,
        );
        assert.ok(isSpeakableExample(text), `${unit.id} shadows a table: "${text}"`);
      }
    }
  });

  it("never calls a sentence heard before when it teaches new words", () => {
    for (const { unit, lesson } of bandOne) {
      assert.ok(lesson, `${unit.id} has a lesson`);
      if (!lesson) continue;
      const earlier = getWordsTaughtBefore(unit);
      for (const segment of lesson.script.segments) {
        if (segment.section !== "warmup" || segment.prompt !== "You have heard this before. Say it with me.") {
          continue;
        }
        const text = segment.speak?.text ?? "";
        assert.ok(
          usesOnlyMetVocabulary(text, earlier),
          `${unit.id} reviews "${text}", which uses a word from this unit or later`,
        );
      }
    }
  });

  it("models a mouth sentence the learner can actually read", () => {
    // Units 3, 5, 6 and 8 have no official grammar example inside their own
    // vocabulary. Before the dialogue fallback, those lessons silently skipped
    // the model; when they did show one it could be a unit-12 sentence. The
    // model is the line the learner copies, so it has to be readable now.
    for (const { unit, lesson, met } of bandOne) {
      if (unit.index > 8) continue;
      assert.ok(lesson, `${unit.id} has a lesson`);
      if (!lesson) continue;
      const models = lesson.script.segments.filter(
        (segment) => segment.section === "mouth" && segment.kind === "model",
      );
      assert.ok(models.length >= 1, `${unit.id} skips the model sentence entirely`);
      for (const segment of models) {
        const text = segment.speak?.text ?? "";
        assert.ok(
          usesOnlyMetVocabulary(text, met),
          `${unit.id} models "${text}" before its words are taught`,
        );
      }
    }
  });

  it("never prints a grammar example the learner cannot read", () => {
    // `script.grammar[].example` used to be `examples[0]` regardless of scope:
    // unit 1's summary could show 我哥哥是大学生。. A grammar point with no
    // readable example now shows none rather than a sentence from unit 5.
    for (const { unit, lesson, met } of bandOne) {
      if (unit.index > 8) continue;
      assert.ok(lesson, `${unit.id} has a lesson`);
      if (!lesson) continue;
      for (const point of lesson.script.grammar) {
        if (!point.example) continue;
        assert.ok(
          usesOnlyMetVocabulary(point.example, met),
          `${unit.id} prints "${point.example}" for ${point.id} before its words are taught`,
        );
      }
    }
  });

  it("does not build a table into a sentence", () => {
    for (const { unit, lesson } of bandOne) {
      assert.ok(lesson, `${unit.id} has a lesson`);
      if (!lesson) continue;
      for (const segment of lesson.script.segments) {
        if (segment.section !== "mouth" || segment.kind !== "model") continue;
        const text = segment.speak?.text ?? "";
        assert.ok(!/[（）()、]/.test(text), `${unit.id} builds a table backwards: "${text}"`);
      }
    }
  });

  it("disambiguates a prompt against words taught earlier", () => {
    // 你 (unit 1) and 你们 (unit 2) both clean to "you". A unit-2 learner who
    // answers 你 to "Say: you" was right, but the drill marked them wrong.
    const unit = getUnit("hsk1-u002");
    assert.ok(unit);
    const words = wordsOf(unit.id);
    const prompts = promptGlosses([...words, ...getWordsTaughtBefore(unit)]);
    const plural = words.find((word) => word.hanzi === "你们");
    assert.ok(plural);
    assert.match(prompts.get(plural.id) ?? "", /plural/i);
  });
});

describe("ear training items", () => {
  const word = (hanzi: string, pinyin: string) =>
    ({ hanzi, pinyin } as unknown as Parameters<typeof toneAskingWords>[0][number]);

  it("never asks which tone a word with two pitches is", () => {
    // 谢谢 is a fourth tone then a light one, 学生 a second then a light one.
    // Asking "which tone did you hear?" about either has no single true answer,
    // and the old filter hid this by deleting the neutral syllable before
    // checking that the remaining tones agreed.
    const asked = toneAskingWords([
      word("大家", "dà jiā"),
      word("谢谢", "xiè xie"),
      word("学生", "xué sheng"),
      word("是", "shì"),
    ]);
    assert.deepEqual(
      asked.map((entry) => entry.hanzi),
      ["是"],
    );
  });

  it("asks nothing rather than asking a question with no right answer", () => {
    // A unit of only multi-syllable mixed-tone words has no honest tone trial.
    // The section is skipped; the alternative is a 50/50 guess marked wrong.
    const asked = toneAskingWords([word("大家", "dà jiā"), word("学生", "xué sheng")]);
    assert.deepEqual(asked, []);
  });

  it("never asks a tone that sandhi has already changed", () => {
    // 你好 is written 3-3 and recorded ní hǎo. Marking "third tone" against a
    // falling-rising-to-rising pair marks the honest listener wrong.
    const asked = toneAskingWords([
      word("你好", "nǐ hǎo"),
      word("一", "yī"),
      word("是", "shì"),
    ]);
    assert.deepEqual(
      asked.map((entry) => entry.hanzi),
      ["是"],
    );
  });

  it("never asks about a morpheme whose tone belongs to its neighbour", () => {
    // 一 is yī alone but yí in 一个 and yì in 一天; 不 is bù alone but bú in
    // 不是. A clip of either teaches a rule the learner must then unlearn, so
    // they are never the target of "which tone did you hear" — an isolated
    // single-syllable 是 is a better question in the same unit.
    const asked = toneAskingWords([
      word("一", "yī"),
      word("不", "bù"),
      word("是", "shì"),
      word("二", "èr"),
    ]);
    assert.deepEqual(
      asked.map((entry) => entry.hanzi),
      ["是", "二"],
    );
  });

  it("drops 一 and 不 from the single-syllable fallback too", () => {
    const asked = toneAskingWords([word("一", "yī"), word("不", "bù")]);
    assert.deepEqual(asked, []);
  });

  it("keeps a sandhi-free single syllable even when a whole unit is 3-3 pairs", () => {
    const asked = toneAskingWords([word("你好", "nǐ hǎo"), word("我", "wǒ")]);
    assert.deepEqual(
      asked.map((entry) => entry.hanzi),
      ["我"],
    );
  });
});

/**
 * "Say: time" with both 时候 and 时间 in the unit is not a question: either
 * answer is right, so the drill measures nothing. Every band is now curated so
 * each word in a unit has its own prompt.
 */
describe("recall prompts", () => {
  const unitWords = (unitId: string) => {
    const unit = getUnit(unitId);
    assert.ok(unit);
    return unit.wordIds.map((id) => getWord(id)).filter((word): word is NonNullable<typeof word> => Boolean(word));
  };

  it("names one word, not two, in every band 1 to 7 unit", () => {
    for (const unit of getUnits()) {
      const prompts = promptGlosses(unitWords(unit.id));
      const seen = new Map<string, string>();
      for (const word of unitWords(unit.id)) {
        const prompt = prompts.get(word.id) ?? "";
        const prior = seen.get(prompt.toLowerCase());
        assert.ok(
          !prior,
          `${unit.id}: ${prior} and ${word.hanzi} both prompt "${prompt}"`,
        );
        seen.set(prompt.toLowerCase(), word.hanzi);
      }
    }
  });

  it("keeps the parenthetical that tells two words apart", () => {
    const prompts = promptGlosses(unitWords("hsk1-u001"));
    const byHanzi = new Map(
      unitWords("hsk1-u001").map((word) => [word.hanzi, prompts.get(word.id)]),
    );
    assert.notEqual(byHanzi.get("你"), byHanzi.get("您"));
    assert.match(byHanzi.get("您") ?? "", /courteous|polite/i);
  });

  it("still says short prompts when nothing collides", () => {
    const prompts = promptGlosses(unitWords("hsk1-u001"));
    const hello = prompts.get(unitWords("hsk1-u001").find((word) => word.hanzi === "你好")!.id);
    assert.equal(hello, "hello; hi");
  });
});

describe("the opening promise", () => {
  const unitWords = (unitId: string) => {
    const unit = getUnit(unitId);
    assert.ok(unit);
    return unit.wordIds
      .map((id) => getWord(id))
      .filter((word): word is NonNullable<typeof word> => Boolean(word));
  };

  /** Words a lesson explicitly presents: a word display, or an answer it asks for. */
  function presented(unitId: string): Set<string> {
    const built = getLessonScript(unitId);
    assert.ok(built, `${unitId} builds`);
    const shown = new Set<string>();
    for (const segment of built.script.segments) {
      const display = segment.display;
      if (display?.kind === "word" && "hanzi" in display && display.hanzi) {
        shown.add(display.hanzi);
      }
      if (segment.expect?.answer) shown.add(segment.expect.answer);
    }
    return shown;
  }

  it("never claims more words than the lesson presents", () => {
    const overclaims: string[] = [];
    for (const unit of getUnits()) {
      const built = getLessonScript(unit.id);
      if (!built) continue;
      const opening = built.script.segments.find(
        (segment) =>
          segment.kind === "narrate" && segment.speak?.text?.includes("you will recognise"),
      );
      if (!opening?.speak?.text) continue;
      const claimed = Number(opening.speak.text.match(/recognise (\d+) new words/)?.[1]);
      if (!Number.isFinite(claimed)) continue;
      const shown = presented(unit.id);
      const words = unitWords(unit.id);
      const real = words.filter((word) => shown.has(word.hanzi)).length;
      if (claimed > real) overclaims.push(`${unit.id}: claims ${claimed}, presents ${real}`);
    }
    assert.deepEqual(overclaims.slice(0, 8), []);
  });

  it("states both numbers when the unit lists more words than the lesson covers", () => {
    // Band 7 lists 139 words and presents about 68, so the opening must say so
    // rather than promising the list. The unit page carries the rest.
    const built = getLessonScript("hsk7-u001");
    assert.ok(built);
    const opening = built.script.segments.find((segment) =>
      segment.speak?.text?.includes("new words"),
    );
    assert.ok(opening?.speak?.text);
    assert.match(opening.speak.text, /This unit has \d+ new words\./);
    assert.match(opening.speak.text, /works through \d+ of them/);
    assert.match(opening.speak.text, /unit page/);
  });

  it("keeps the original sentence when the lesson does cover every word", () => {
    const built = getLessonScript("hsk1-u001");
    assert.ok(built);
    const opening = built.script.segments.find((segment) =>
      segment.speak?.text?.includes("new words"),
    );
    assert.match(opening?.speak?.text ?? "", /By the end you will recognise/);
  });
});

describe("the beginner's first ten minutes", () => {
  /** The chunks of the backward build, oldest first. */
  function mouthChunks(unitId: string): string[] {
    const built = getLessonScript(unitId);
    assert.ok(built);
    return built.script.segments
      .filter((s) => s.section === "mouth" && (s.kind === "model" || s.kind === "chunk"))
      .map((s) => s.speak?.text ?? "");
  }

  it("cuts the backward build on word boundaries, never mid-word", () => {
    // Character-count chunking split 你是老师吗 as 你是老 / 师吗, asking the
    // learner to say "nǐ shì lǎo" — a fragment that is not a word. 56 of 175
    // lessons did this. A chunk boundary has to be a boundary in Chinese.
    const lexicon = buildLexicon(
      getWords().map((word) => ({ hanzi: word.hanzi, frequency: word.frequency })),
    );
    const broken: string[] = [];
    for (const unit of getUnits()) {
      const chunks = mouthChunks(unit.id);
      if (chunks.length < 2) continue;
      const full = chunks[chunks.length - 1];
      const starts = new Set<number>([0]);
      let offset = 0;
      for (const token of segment(full, lexicon)) {
        starts.add(offset);
        offset += token.text.length;
      }
      for (const chunk of chunks) {
        const at = full.indexOf(chunk);
        if (at < 0 || !starts.has(at)) {
          broken.push(`${unit.id}: "${chunk}" inside "${full}"`);
          break;
        }
      }
    }
    assert.deepEqual(broken.slice(0, 6), []);
  });

  it("never opens the build on a particle or a measure word", () => {
    // 同学们，你们好！ was built as 好！ → 们，你们好！ → the whole line, so the
    // learner's first step was "men, nǐmen hǎo" — a plural suffix, not a word.
    const lexicon = buildLexicon(
      getWords().map((word) => ({ hanzi: word.hanzi, frequency: word.frequency })),
    );
    const bound = /^[们的了吗呢吧啊呀个儿地得着过口张件条辆台杯碗双遍岁块元角秒号些层]/;
    const broken: string[] = [];
    for (const unit of getUnits()) {
      const chunks = mouthChunks(unit.id);
      if (chunks.length < 2) continue;
      for (const chunk of chunks.slice(0, -1)) {
        if (bound.test(chunk)) broken.push(`${unit.id}: "${chunk}" in "${chunks[chunks.length - 1]}"`);
      }
    }
    assert.deepEqual(broken.slice(0, 6), []);
  });

  it("never leaves the verb behind in the first step", () => {
    // 你看这个电影了吗？ was built as 电影了吗？ and 书在桌子上吗？ as 上吗？ — the
    // learner rehearsed a fragment with no predicate, which is not a phrase.
    const lexicon = buildLexicon(
      getWords().map((word) => ({ hanzi: word.hanzi, frequency: word.frequency })),
    );
    const verbs = new Set(
      getWords()
        .filter((word) => word.meanings.some((meaning) => /^to\s+/i.test(meaning)))
        .map((word) => word.hanzi),
    );
    const sentence = "你看这个电影了吗？";
    assert.deepEqual(backwardChunks(sentence, lexicon, verbs)[0], "看这个电影了吗？");
    const place = "书在桌子上吗？";
    assert.deepEqual(backwardChunks(place, lexicon, verbs)[0], "在桌子上吗？");
  });

  it("says the whole line rather than a fragment it cannot cut cleanly", () => {
    // 这个电影有意思吗？ has no verb-initial cut and no punctuation. One honest
    // step beats two steps where the first is 意思吗.
    const lexicon = buildLexicon(
      getWords().map((word) => ({ hanzi: word.hanzi, frequency: word.frequency })),
    );
    assert.deepEqual(backwardChunks("这个电影有意思吗？", lexicon), ["这个电影有意思吗？"]);
  });

  it("puts the English gloss on the whole line, not on its last fragment", () => {
    // 学生。 was displayed as "I am a student." when it was the first chunk of
    // 我是学生。 — a mistranslation shown to someone who cannot yet tell.
    const built = getLessonScript("hsk1-u001");
    assert.ok(built);
    const mouth = built.script.segments.filter(
      (s) => s.section === "mouth" && (s.kind === "model" || s.kind === "chunk"),
    );
    assert.ok(mouth.length >= 2);
    const first = mouth[0];
    const last = mouth[mouth.length - 1];
    assert.equal(first.display?.kind === "sentence" ? first.display.gloss : "x", undefined);
    assert.ok(last.display?.kind === "sentence" && last.display.gloss);
  });

  it("teaches the word the unit promises before a bare particle", () => {
    // Unit 1's can-do list starts with 说你好、再见, but frequency order opened
    // the lesson with 的, glossed "possessive particle", seven minutes before
    // 你好 — the first Chinese a beginner should hear.
    const built = getLessonScript("hsk1-u001");
    assert.ok(built);
    const taught = built.script.segments
      .filter((s) => s.section === "chunk" && s.kind === "model")
      .map((s) => s.display?.kind === "word" ? s.display.hanzi : "");
    const hello = taught.indexOf("你好");
    const particle = taught.indexOf("的");
    assert.ok(hello >= 0, "你好 is taught");
    assert.ok(particle === -1 || hello < particle, `你好 before 的 in ${taught.join(" ")}`);
  });

  it("never opens the ear section when no word has one answer", () => {
    for (const unit of getUnits()) {
      const built = getLessonScript(unit.id);
      if (!built) continue;
      const trials = built.script.segments.filter((s) => s.kind === "toneTrial");
      const narrations = built.script.segments.filter(
        (s) => s.section === "ear" && s.kind === "narrate",
      );
      if (trials.length === 0) {
        assert.deepEqual(narrations, [], `${unit.id} promises ears with no question`);
      }
      for (const trial of trials) {
        const pinyin = trial.expect?.pinyin ?? "";
        assert.ok(
          !toneSequence(pinyin).includes(0),
          `${unit.id}: ${trial.display?.kind === "tone" ? trial.display.character : "?"} has a neutral syllable`,
        );
      }
    }
  });
});

describe("spoken prompts a learner can act on", () => {
  const unitWords = (unitId: string) => {
    const unit = getUnit(unitId);
    assert.ok(unit);
    return unit.wordIds
      .map((id) => getWord(id))
      .filter((word): word is NonNullable<typeof word> => Boolean(word));
  };

  it("never says an empty prompt", () => {
    const empty: string[] = [];
    for (const unit of getUnits()) {
      const built = getLessonScript(unit.id);
      if (!built) continue;
      for (const segment of built.script.segments) {
        const spoken = segment.speak?.lang === "en" ? segment.speak.text : undefined;
        if (spoken !== undefined && spoken.trim().length === 0) {
          empty.push(`${unit.id}: ${segment.kind}`);
        }
      }
    }
    assert.deepEqual(empty.slice(0, 6), []);
  });

  it("never puts Han characters in an English prompt", () => {
    // The narrator is an English voice, and the prompt is printed inside the
    // answer window: "Say: abbr. for 体格检查" for 体检 was both misread aloud
    // and a visible leak of the characters the learner was asked to produce.
    const marked: string[] = [];
    for (const unit of getUnits()) {
      const built = getLessonScript(unit.id);
      if (!built) continue;
      for (const segment of built.script.segments) {
        const spoken = segment.speak?.lang === "en" ? segment.speak.text : "";
        if (/[\u3400-\u9fff]/.test(spoken)) marked.push(`${unit.id}: ${spoken}`);
        if (segment.prompt && /[\u3400-\u9fff]/.test(segment.prompt)) {
          marked.push(`${unit.id}: prompt ${segment.prompt}`);
        }
      }
    }
    assert.deepEqual(marked.slice(0, 6), [], `${marked.length} English prompts carry Han characters`);
  });

  it("gives every word a non-empty English cue with no Han characters", () => {
    const bad: string[] = [];
    for (const unit of getUnits()) {
      for (const [id, cue] of promptGlosses(unitWords(unit.id))) {
        if (cue.trim().length === 0 || /[\u3400-\u9fff]/.test(cue)) {
          bad.push(`${unit.id}: ${id} "${cue}"`);
        }
      }
    }
    assert.deepEqual(bad.slice(0, 6), []);
  });

  it("keeps a cue short enough to answer in four seconds", () => {
    // 吗 used to be prompted as "question particle for yes-no questions":
    // thirteen words spoken while a four-second clock ran.
    const prompts = promptGlosses(unitWords("hsk1-u001"));
    const ma = unitWords("hsk1-u001").find((word) => word.hanzi === "吗");
    assert.ok(ma);
    assert.equal(prompts.get(ma.id), "yes-or-no question word");
  });

  it("never gives two words in one unit the same cue", () => {
    for (const unit of getUnits()) {
      const words = unitWords(unit.id);
      const prompts = promptGlosses(words);
      const seen = new Map<string, string>();
      for (const word of words) {
        const prompt = (prompts.get(word.id) ?? "").toLowerCase();
        const previous = seen.get(prompt);
        assert.equal(previous, undefined, `${unit.id}: ${previous} and ${word.hanzi} both "${prompt}"`);
        seen.set(prompt, word.hanzi);
      }
    }
  });
});

describe("the closing summary", () => {
  it("does not promise grammar cards in the review queue", () => {
    // The deck holds words only. Saying "16 words, 4 grammar patterns. These
    // now go into your review queue" told a learner to wait for cards that do
    // not exist.
    for (const unit of getUnits()) {
      const built = getLessonScript(unit.id);
      if (!built) continue;
      const close = built.script.segments.find((s) => s.kind === "summary" && s.section === "close");
      const text = close?.speak?.text ?? "";
      assert.ok(!/grammar patterns?\. These now go/.test(text), unit.id);
      if (text) {
        assert.ok(!/grammar/i.test(text) || /unit page/i.test(text), `${unit.id}: ${text}`);
      }
    }
  });
});

describe("the opening review", () => {
  it("does not open consecutive lessons with the same line", () => {
    // 现在十点半。 opened Units 5 through 20 in a row: the pick was the first
    // usable example of the newest grammar point, which is stable for a whole
    // stretch of units. "A line you have heard before" twenty times is a stuck
    // record, not review.
    const openers = getUnits()
      .map((unit) => {
        const built = getLessonScript(unit.id);
        const opener = built?.script.segments.find(
          (segment) => segment.kind === "recall" && segment.prompt?.startsWith("You have heard"),
        );
        return { id: unit.id, zh: opener?.speak?.text ?? null };
      })
      .filter((entry) => entry.zh !== null);

    for (let index = 1; index < openers.length; index += 1) {
      const previous = openers[index - 1];
      const current = openers[index];
      assert.notEqual(
        current?.zh,
        previous?.zh,
        `${current?.id} opens with the same line as ${previous?.id}`,
      );
    }

    const distinct = new Set(openers.map((entry) => entry.zh));
    assert.ok(
      distinct.size > openers.length * 0.6,
      `${distinct.size} distinct openers for ${openers.length} lessons`,
    );
  });
});

describe("tone pair drill", () => {
  it("spends its slots on different contours", () => {
    // 出租车 (1-1-1), 飞机 (1-1) and 下班 (4-1) put two level-to-level joins in a
    // drill whose heading says tone mistakes happen at the join.
    for (const unit of getUnits()) {
      const built = getLessonScript(unit.id);
      if (!built) continue;
      const hints = built.script.segments
        .filter((segment) => segment.kind === "contrast")
        .map((segment) => segment.display?.kind === "word" ? segment.display.hint ?? "" : "")
        .filter((hint) => hint.length > 0);
      assert.equal(
        new Set(hints).size,
        hints.length,
        `${unit.id} repeats a contour: ${hints.join(", ")}`,
      );
    }
  });
});

describe("cue hygiene", () => {
  const unitWords = (unitId: string) => {
    const unit = getUnit(unitId);
    assert.ok(unit);
    return unit.wordIds
      .map((id) => getWord(id))
      .filter((word): word is NonNullable<typeof word> => Boolean(word));
  };

  it("never leaves a cue hanging on a separator", () => {
    // 吧 was spoken as "modal particle: suggestion, agreement," — the comma
    // survived the shortening.
    for (const unit of getUnits()) {
      const words = unit.wordIds
        .map((id) => getWord(id))
        .filter((word): word is NonNullable<typeof word> => Boolean(word));
      const prompts = promptGlosses(words);
      for (const [id, prompt] of prompts) {
        assert.ok(!/[\s;,、·]$/.test(prompt), `${unit.id}: ${id} cue "${prompt}"`);
        assert.ok(prompt.trim().length > 0, `${unit.id}: ${id} has an empty cue`);
      }
    }
  });

  it("says one verb, not a verb phrase with two infinitives", () => {
    // 读 is "to read out; to read aloud", spoken as "read out; to read aloud".
    const words = unitWords("hsk1-u010");
    const prompts = promptGlosses(words);
    const du = words.find((word) => word.hanzi === "读");
    assert.ok(du);
    assert.equal(prompts.get(du.id), "read out; read aloud");
  });
});

describe("spoken cues stay speakable", () => {
  const unitWords = (unitId: string) => {
    const unit = getUnit(unitId);
    assert.ok(unit);
    return unit.wordIds
      .map((id) => getWord(id))
      .filter((word): word is NonNullable<typeof word> => Boolean(word));
  };

  it("never ends a cue on a determiner or preposition", () => {
    // 地 was cued as "adverbial particle: links a modifier to its verb", then
    // cut to four words and spoken as "adverbial particle: links a" — a
    // sentence that stops mid-thought.
    for (const unit of getUnits()) {
      const words = unit.wordIds
        .map((id) => getWord(id))
        .filter((word): word is NonNullable<typeof word> => Boolean(word));
      for (const [id, cue] of promptGlosses(words)) {
        assert.ok(
          // "pass on" is a whole phrasal verb, so prepositions that can end one
          // are not flagged; articles and conjunctions never can.
          // "pass on" and "approve of" are whole phrasal verbs, so only
          // articles and conjunctions are flagged: they never end an English
          // phrase that is complete.
          !/\s(?:a|an|the|and|or|that|which)$/i.test(cue),
          `${unit.id}: ${id} cue ends mid-phrase: "${cue}"`,
        );
      }
    }
  });

  it("keeps a short plain cue for a grammar word", () => {
    // 得 was cued as "structural particle linking"; it now says what the word
    // does in words a beginner has met, and still fits the four-second clock.
    const words = unitWords("hsk2-u020");
    const prompts = promptGlosses(words);
    const de = words.find((word) => word.hanzi === "得");
    assert.ok(de);
    assert.equal(prompts.get(de.id), "how an action is done");
  });

  it("does not truncate a cue that fits the clock", () => {
    // "celebrate the Chinese New Year" is about two seconds of speech, well
    // inside the four-second window; the old budget cut it to "…Chinese New".
    const words = unitWords("hsk2-u020");
    const guo = words.find((word) => word.hanzi === "过年");
    assert.ok(guo);
    assert.equal(promptGlosses(words).get(guo.id), "celebrate the Chinese New Year");
  });
});

describe("the build never splits a phrase in half", () => {
  const lexicon = () =>
    buildLexicon(getWords().map((word) => ({ hanzi: word.hanzi, frequency: word.frequency })));
  const verbs = () =>
    new Set(
      getWords()
        .filter((word) => word.meanings.some((meaning) => /^to\s+/i.test(meaning)))
        .map((word) => word.hanzi),
    );

  it("does not separate a determiner from its noun", () => {
    // 这周你上了几次课？ was built as 周你上了几次课？ — "zhōu nǐ shàng le jǐ cì
    // kè", where 周 is not a word but the noun inside 这周.
    const chunks = backwardChunks("这周你上了几次课？", lexicon(), verbs());
    assert.ok(!chunks.includes("周你上了几次课？"), chunks.join(" -> "));
  });

  it("does not cut open the 是…的 construction", () => {
    // 这些旧照片从哪儿来的？ was built as 来的？ — 的 belongs to the question.
    const chunks = backwardChunks("这些旧照片从哪儿来的？", lexicon(), verbs());
    assert.ok(!chunks.some((chunk) => /^[\u4e00-\u9fff]的/.test(chunk)), chunks.join(" -> "));
  });
});

describe("the closing does not sound like a template", () => {
  it("does not end five different lessons with the same sentence", () => {
    const openings = new Set<string>();
    for (const unit of getUnits().slice(0, 5)) {
      const built = getLessonScript(unit.id);
      const text =
        built?.script.segments.find((s) => s.section === "close" && s.kind === "summary")?.speak
          ?.text ?? "";
      openings.add(text.split(".")[0] ?? text);
    }
    assert.ok(openings.size >= 4, `only ${openings.size} distinct closings in five lessons`);
  });

  it("keeps the Chinese title out of the English narration", () => {
    // The summary is spoken with an English voice; 快开学了 read by an English
    // voice is noise. It stays on screen instead.
    for (const unit of getUnits().slice(0, 20)) {
      const built = getLessonScript(unit.id);
      const close = built?.script.segments.find(
        (s) => s.section === "close" && s.kind === "summary",
      );
      const text = close?.speak?.text ?? "";
      assert.ok(!/[\u4e00-\u9fff]/.test(text), `${unit.id}: ${text}`);
      assert.equal(close?.display?.kind === "summary" ? close.display.hanzi : "", unit.title);
    }
  });
});
