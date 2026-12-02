/**
 * Segmenting Chinese text into words, without a model.
 *
 * Coverage numbers are only as honest as the segmentation under them. Chinese
 * is written without spaces, so "how much of this can the learner read" needs a
 * word split first: counting single characters would overstate comprehension
 * (认 in 认为 is not the word 认), and counting only lexicon matches would
 * understate it.
 *
 * The split is a minimum-cost path over the string — a unigram language model
 * with the frequency ranks the HSK list already carries. Greedy longest-match
 * was here first and it was wrong often enough to matter: 有时间 split as
 * 有时/间, because 有时 is a real word that happens to be two characters long.
 * A cost-per-token search fixes that without a trained tagger, because
 * 有·时间 is a far likelier pair than 有时·间, and the ranks say so.
 *
 * It is still an estimate: without context, 研究生命 is genuinely ambiguous
 * (研究生·命 or 研究·生命). The UI therefore calls the figure an estimate
 * rather than a measurement. What the split must not do is invent knowledge: a
 * run that matches nothing becomes single-character tokens, which count as
 * unknown unless the learner's vocabulary includes that character.
 */

/** A token in the segmented text. */
export interface Token {
  text: string;
  /** Index into the original string, for rendering. */
  start: number;
  end: number;
  /**
   * `word` and `char` are measured. `name` is a proper noun (北京, 小高) and
   * `other` is punctuation, digits, Latin or whitespace — both are ignored by
   * coverage, because a name is not vocabulary to learn.
   */
  kind: "word" | "char" | "name" | "other";
}

const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;

export function isChinese(text: string): boolean {
  return text.length > 0 && [...text].every((character) => CJK.test(character));
}

export interface Lexicon {
  words: ReadonlySet<string>;
  /** Longest word, so the search never looks further than it must. */
  maxLength: number;
  /**
   * Cost of using a word as one token: the log of its frequency rank. Lower is
   * better; the ranks come from the HSK list, where 1 is the most common word.
   */
  cost: ReadonlyMap<string, number>;
  /** Cost of a character that is not a word of its own: rare, so expensive. */
  charCost: number;
}

export type LexiconEntry = string | { hanzi: string; frequency?: number | null; id?: string };

/**
 * The cost of one more token, in the same units as `log(frequency rank)`.
 *
 * Ranks are not commensurable across the two tables the model reads: 是 is the
 * fourth most frequent *character*, 可 the ninety-sixth, yet 可是 — a Band 3
 * word and the one a learner should recognise — ranks 404th. Summing two
 * character ranks beat the word and split 可是 into 可 · 是, which is wrong in a
 * way that reaches the learner: the reading page then offers 可 ("can; may") as
 * a word to learn from "可是兔子再也没有出现".
 *
 * The constant is the boundary factor, and it is deliberately small: a sequence
 * of two words is not as likely as the product of their ranks suggests, so a
 * boundary costs something — but about 1.5:1, not the 400:1 a first attempt
 * used. A large penalty fixes 可是 and breaks 一个人: 个人 is a real word, so a
 * big per-token charge makes 一 · 个人 cheaper than 一 · 个 · 人, which turns
 * "eating alone" into "eating an individual" and put a Band 5 word into a Band 4
 * text. What rescues the unranked compounds below is the teaching-order
 * fallback, not the token count.
 */
const TOKEN_COST = Math.log(1.5);

/**
 * Build the matcher.
 *
 * Accepts bare strings (for tests and small ad-hoc vocabularies) and word rows
 * with a frequency rank. Without a rank, a word is treated as middling, which
 * keeps the search shaped like longest-match without letting a rare long word
 * beat a common two-word split.
 */
export function buildLexicon(entries: Iterable<LexiconEntry>): Lexicon {
  const set = new Set<string>();
  const cost = new Map<string, number>();
  let maxLength = 1;
  let worstRank = 1;

  const rows: Array<{ hanzi: string; rank: number; order: number }> = [];
  for (const entry of entries) {
    const hanzi = typeof entry === "string" ? entry : entry.hanzi;
    if (hanzi.length === 0) continue;
    const rank = typeof entry === "string" ? undefined : (entry.frequency ?? undefined);
    // `w00123` is the word's position in the course's own teaching order. It is
    // not a corpus frequency, but for a word with no rank it is a far better
    // guess than the median: 你好 is word 16 and 个人 is word 6,000-something,
    // and the segmenter should not need a frequency table to know that.
    const order =
      typeof entry === "string" ? 0 : Number(/^w(\d+)$/.exec(entry.id ?? "")?.[1] ?? 0);
    set.add(hanzi);
    maxLength = Math.max(maxLength, [...hanzi].length);
    if (rank && Number.isFinite(rank) && rank > 0) worstRank = Math.max(worstRank, rank);
    rows.push({ hanzi, rank: rank && rank > 0 ? rank : 0, order });
  }

  for (const { hanzi, rank, order } of rows) {
    // A ranked word uses its rank. An unranked one falls back to its place in
    // the syllabus; only a word with neither — an ad-hoc test vocabulary — sits
    // at the median.
    const effective =
      rank > 0 ? rank : order > 0 ? order : Math.max(1, Math.sqrt(worstRank) * 20);
    cost.set(hanzi, Math.log(effective));
  }

  // A character that is not a word of its own is worth less than any real word:
  // charge it more than the rarest ranked word, so the search prefers words.
  const charCost = Math.log(worstRank) + Math.log(6);

  return { words: set, maxLength, cost, charCost };
}

/**
 * Split text into tokens.
 *
 * Whitespace and punctuation between Chinese runs are dropped entirely: they
 * would otherwise dominate the token count of a punctuated dialogue.
 */
export function segment(
  text: string,
  lexicon: Lexicon,
  names: ReadonlySet<string> = EMPTY_NAMES,
): Token[] {
  const characters = [...text];
  const tokens: Token[] = [];

  // Offsets in code units, because the caller slices the original string.
  const offsets: number[] = [];
  let offset = 0;
  for (const character of characters) {
    offsets.push(offset);
    offset += character.length;
  }
  offsets.push(offset);

  let index = 0;
  while (index < characters.length) {
    const character = characters[index]!;
    if (!CJK.test(character)) {
      // Punctuation, digits, Latin: not a word and not measured.
      let end = index + 1;
      while (end < characters.length && !CJK.test(characters[end]!)) end += 1;
      tokens.push({
        text: characters.slice(index, end).join(""),
        start: offsets[index]!,
        end: offsets[end]!,
        kind: "other",
      });
      index = end;
      continue;
    }

    // The whole Chinese run is split as one unit, so a word may not straddle a
    // comma. Splitting per run also keeps the search small.
    let runEnd = index;
    while (runEnd < characters.length && CJK.test(characters[runEnd]!)) runEnd += 1;

    for (const piece of splitRun(characters, index, runEnd, lexicon, names, offsets)) {
      tokens.push(piece);
    }
    index = runEnd;
  }

  return tokens;
}

/**
 * Minimum-cost path through one run of Chinese characters.
 *
 * `best[i]` is the cheapest way to tokenise everything before the run's i-th
 * character; `from[i]` records where the last token started, so the split can
 * be rebuilt by walking backwards.
 */
function splitRun(
  characters: readonly string[],
  start: number,
  end: number,
  lexicon: Lexicon,
  names: ReadonlySet<string>,
  offsets: readonly number[],
): Token[] {
  const length = end - start;
  const best = new Array<number>(length + 1).fill(Number.POSITIVE_INFINITY);
  const from = new Array<number>(length + 1).fill(-1);
  const kind = new Array<Token["kind"]>(length + 1).fill("char");
  best[0] = 0;

  // A name is cheap to be, because a name is one word, not a sequence: without
  // this 小高 would split into 小 + 高 and 北京 into 北 + 京.
  const nameCost = Math.log(NAME_RANK);

  for (let position = 0; position < length; position += 1) {
    if (!Number.isFinite(best[position]!)) continue;
    const absolute = start + position;

    // Characters first, so no run is ever untokenised.
    const single = characters[absolute]!;
    const singleCost = (lexicon.cost.get(single) ?? lexicon.charCost) + TOKEN_COST;
    if (best[position]! + singleCost < best[position + 1]!) {
      best[position + 1] = best[position]! + singleCost;
      from[position + 1] = position;
      kind[position + 1] = names.has(single)
        ? "name"
        : lexicon.words.has(single)
          ? "word"
          : "char";
    }

    const limit = Math.min(Math.max(lexicon.maxLength, maxNameLength(names)), end - absolute);
    for (let size = 2; size <= limit; size += 1) {
      const candidate = characters.slice(absolute, absolute + size).join("");
      const isName = names.has(candidate);
      const base = isName ? nameCost : lexicon.cost.get(candidate);
      if (base === undefined) continue;
      const cost = base + TOKEN_COST;
      if (best[position]! + cost < best[position + size]!) {
        best[position + size] = best[position]! + cost;
        from[position + size] = position;
        kind[position + size] = isName ? "name" : "word";
      }
    }
  }

  const pieces: Token[] = [];
  let cursor = length;
  while (cursor > 0) {
    const previous = from[cursor]!;
    const absoluteStart = start + previous;
    const absoluteEnd = start + cursor;
    pieces.push({
      text: characters.slice(absoluteStart, absoluteEnd).join(""),
      start: offsets[absoluteStart]!,
      end: offsets[absoluteEnd]!,
      kind: kind[cursor]!,
    });
    cursor = previous;
  }
  return pieces.reverse();
}

/** Words and characters only: what coverage is measured over. */
export function contentTokens(tokens: readonly Token[]): Token[] {
  return tokens.filter((token) => token.kind === "word" || token.kind === "char");
}

/** Name tokens, so the reader can list the cast rather than the vocabulary. */
export function nameTokens(tokens: readonly Token[]): Token[] {
  return tokens.filter((token) => token.kind === "name");
}

const EMPTY_NAMES: ReadonlySet<string> = new Set<string>();

/** Names are treated as this frequent, which beats any real word. */
const NAME_RANK = 1.5;

const nameLengthCache = new WeakMap<ReadonlySet<string>, number>();

function maxNameLength(names: ReadonlySet<string>): number {
  if (names.size === 0) return 1;
  const cached = nameLengthCache.get(names);
  if (cached !== undefined) return cached;
  let longest = 1;
  for (const name of names) longest = Math.max(longest, [...name].length);
  nameLengthCache.set(names, longest);
  return longest;
}
