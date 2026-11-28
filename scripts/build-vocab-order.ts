#!/usr/bin/env node
/**
 * Build the frequency order the vocabulary size test samples.
 *
 *   npx tsx scripts/build-vocab-order.ts [--target 22000] [--dry-run]
 *
 * Why this exists: `lexicon.20000` needs an order twenty thousand words deep.
 * The word spine is the HSK vocabulary, which ends at 10,068 ranked words, so
 * the last two fifths of a 20,000-word test would ask nothing at all.
 *
 * The raw list is subtitles (`content/vendor/frequency/zh_cn_50k.txt`, MIT), and
 * subtitle text is tokenised loosely: it carries English, traditional forms and
 * whole phrases (这是, 我要). This script turns it into an order a four-option
 * test can ask:
 *
 *   1. Keep tokens that are Chinese characters only — no Latin, no digits.
 *   2. Fold traditional forms onto their simplified ones through CC-CEDICT, so
 *      ！們 and 们 are one word rather than two half-popular ones.
 *   3. Keep only tokens CC-CEDICT can actually gloss. A word with no gloss
 *      cannot be an option, and a phrase the dictionary lacks is evidence about
 *      the tokeniser rather than about the language.
 *   4. Apply the hand-curated overrides, which exist because the first sense in
 *      an open dictionary is often the wrong one for a learner (被 as "quilt").
 *
 * Output: `content/generated/vocab-order.json`, with the source, licence and
 * hash recorded beside the ranks so a later reader can check what was measured.
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { numericToMarked } from "@/lib/content/pinyin";
import { shortGloss } from "@/lib/drills/script";

const ROOT = process.cwd();
const RAW_PATH = path.join(ROOT, "content", "vendor", "frequency", "zh_cn_50k.txt");
const CEDICT_PATH = path.join(ROOT, "content", "vendor", "cedict.u8");
const OVERRIDES_PATH = path.join(ROOT, "content", "vendor", "word-overrides.json");
const WORDS_PATH = path.join(ROOT, "content", "generated", "words.json");
const OUT_PATH = path.join(ROOT, "content", "generated", "vocab-order.json");

const SOURCE_URL =
  "https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/zh_cn/zh_cn_50k.txt";
const LICENCE = "MIT (c) 2016 Hermit Dave";

const DEFAULT_TARGET = 22_000;
const MAX_HANZI = 6;

/**
 * A sense that is actually a meaning.
 *
 * The same rule `lib/drills/vocab.ts` applies at runtime: CC-CEDICT
 * cross-references ("see 主") and erhua notes are pointers, not meanings, and
 * used as an option they are unanswerable.
 */
const NOT_A_MEANING = /^(see |variant of|used in|same as|also written|old variant|erhua)\b/i;

interface Options {
  target: number;
  dryRun: boolean;
}

function parseArgs(argv: string[]): Options {
  const options: Options = { target: DEFAULT_TARGET, dryRun: false };
  const args = [...argv];
  while (args.length > 0) {
    const token = args.shift()!;
    const eq = token.indexOf("=");
    const flag = eq === -1 ? token : token.slice(0, eq);
    const inline = eq === -1 ? undefined : token.slice(eq + 1);
    switch (flag) {
      case "--target": {
        const raw = inline ?? args.shift();
        const value = Number(raw);
        if (!Number.isInteger(value) || value < 1000) {
          throw new Error(`--target must be an integer of at least 1000, got "${raw}".`);
        }
        options.target = value;
        break;
      }
      case "--dry-run":
        options.dryRun = true;
        break;
      case "-h":
      case "--help":
        console.log("Build the vocabulary frequency order. See the header of this file.");
        process.exit(0);
        break;
      default:
        throw new Error(`Unknown option "${token}".`);
    }
  }
  return options;
}

const HANZI_ONLY = /^[\u4e00-\u9fff]+$/;

interface CedictEntry {
  pinyin: string;
  defs: string;
}

function loadCedict(): { byWord: Map<string, CedictEntry>; tradToSimp: Map<string, string> } {
  const byWord = new Map<string, CedictEntry>();
  const tradToSimp = new Map<string, string>();
  const line = /^(\S+) (\S+) \[([^\]]+)\] \/(.*)\/$/;

  for (const text of fs.readFileSync(CEDICT_PATH, "utf8").split("\n")) {
    if (!text || text.startsWith("#")) continue;
    const match = line.exec(text.trim());
    if (!match) continue;
    const [, traditional, simplified, pinyin, defs] = match;
    if (traditional !== simplified) tradToSimp.set(traditional, simplified);
    // Prefer the simplified spelling when both are present, which is the key the
    // rest of the app uses.
    if (!byWord.has(simplified)) byWord.set(simplified, { pinyin, defs });
    // A traditional-only form is still readable when the token is traditional.
    if (!byWord.has(traditional)) byWord.set(traditional, { pinyin, defs });
  }
  return { byWord, tradToSimp };
}

function loadOverrides(): Map<string, string> {
  const overrides = new Map<string, string>();
  const raw = JSON.parse(fs.readFileSync(OVERRIDES_PATH, "utf8")) as Record<string, unknown>;
  for (const [hanzi, value] of Object.entries(raw)) {
    if (hanzi.startsWith("_")) continue;
    if (typeof value !== "object" || value === null) continue;
    const meanings = (value as Record<string, unknown>).meanings;
    if (!Array.isArray(meanings) || meanings.length === 0) continue;
    const first = meanings[0];
    if (typeof first === "string" && first.trim()) overrides.set(hanzi, first);
  }
  return overrides;
}

function loadBands(): Map<string, number> {
  const bands = new Map<string, number>();
  const words = JSON.parse(fs.readFileSync(WORDS_PATH, "utf8")) as Array<{
    hanzi?: string;
    band?: number;
    bands?: number[];
  }>;
  for (const word of words) {
    if (typeof word.hanzi !== "string") continue;
    const band = typeof word.band === "number" ? word.band : word.bands?.[0];
    if (typeof band !== "number") continue;
    const held = bands.get(word.hanzi);
    if (held === undefined || band < held) bands.set(word.hanzi, band);
  }
  return bands;
}

interface OrderEntry {
  hanzi: string;
  pinyin: string;
  gloss: string;
  /** Corpus count, kept for provenance rather than for the drill. */
  count: number;
  rank: number;
  /** Lowest HSK band that teaches it, or 7 when the syllabus never does. */
  band: number;
}

function main(): void {
  const options = parseArgs(process.argv.slice(2));

  for (const file of [RAW_PATH, CEDICT_PATH, OVERRIDES_PATH]) {
    if (!fs.existsSync(file)) {
      throw new Error(
        `Missing ${path.relative(ROOT, file)}. The raw list is fetched with:\n` +
          `  curl -o content/vendor/frequency/zh_cn_50k.txt ${SOURCE_URL}\n` +
          "See content/vendor/frequency/PROVENANCE.md.",
      );
    }
  }

  const raw = fs.readFileSync(RAW_PATH);
  const digest = createHash("sha256").update(raw).digest("hex");
  const { byWord, tradToSimp } = loadCedict();
  const overrides = loadOverrides();
  const bands = loadBands();

  const lines = raw.toString("utf8").split("\n");
  let cjk = 0;
  let folded = 0;
  let withoutGloss = 0;
  let unreadable = 0;
  let outsideRange = 0;
  const counts = new Map<string, number>();

  for (const text of lines) {
    const trimmed = text.trim();
    if (!trimmed) continue;
    const split = trimmed.lastIndexOf(" ");
    if (split <= 0) continue;
    const token = trimmed.slice(0, split);
    const count = Number(trimmed.slice(split + 1));
    if (!Number.isFinite(count)) continue;
    if (!HANZI_ONLY.test(token)) continue;
    if ([...token].length > MAX_HANZI) continue;
    cjk += 1;

    const simplified = tradToSimp.get(token) ?? token;
    if (simplified !== token) folded += 1;
    // Folding can land on a character outside the block the fonts and the eye
    // expect: 㝉 and 㖞 are Extension A, 𦈡 is outside the basic plane. A test
    // built on those measures glyph coverage rather than vocabulary.
    if (!HANZI_ONLY.test(simplified)) {
      outsideRange += 1;
      continue;
    }
    // The same word arrives twice as 我们 and 我們; keep the larger count so the
    // rank reflects the word rather than the script it was written in.
    counts.set(simplified, Math.max(counts.get(simplified) ?? 0, count));
  }

  const ordered = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh"));
  const entries: OrderEntry[] = [];

  for (const [hanzi, count] of ordered) {
    if (entries.length >= options.target) break;

    const override = overrides.get(hanzi);
    let gloss = "";
    if (override) {
      gloss = shortGloss(override);
    } else {
      const entry = byWord.get(hanzi);
      if (!entry) {
        withoutGloss += 1;
        continue;
      }
      const first = entry.defs.split("/").find((part) => part.trim());
      if (!first) {
        unreadable += 1;
        continue;
      }
      gloss = shortGloss(first);
    }
    // The pointer check runs on the gloss that will be shown, not on the raw
    // sense: an override can carry "used in ..." just as CEDICT can, and the
    // runtime applies the same rule to this file.
    if (!gloss || NOT_A_MEANING.test(gloss)) {
      unreadable += 1;
      continue;
    }

    // CC-CEDICT writes `[pinyin]` numerically; the drill shows tone marks.
    const entry = byWord.get(hanzi);
    const pinyin = entry?.pinyin ? numericToMarked(entry.pinyin) : "";
    entries.push({
      hanzi,
      pinyin,
      gloss,
      count,
      rank: entries.length + 1,
      band: bands.get(hanzi) ?? 7,
    });
  }

  // Two words that gloss identically make an item unanswerable rather than
  // hard, so count them even though the drill already avoids pairing them.
  const byGloss = new Map<string, string[]>();
  for (const entry of entries) {
    const list = byGloss.get(entry.gloss) ?? [];
    list.push(entry.hanzi);
    byGloss.set(entry.gloss, list);
  }
  const collisions = [...byGloss.values()].filter((list) => list.length > 1).length;

  const payload = {
    source: "FrequencyWords (OpenSubtitles), zh_cn_50k",
    url: SOURCE_URL,
    licence: LICENCE,
    sha256: digest,
    fetchedAt: "2026-11-29",
    stats: {
      rawLines: lines.filter((line) => line.trim()).length,
      cjkTokens: cjk,
      foldedTraditional: folded,
      uniqueWords: counts.size,
      kept: entries.length,
      droppedWithoutGloss: withoutGloss,
      droppedUnreadable: unreadable,
      droppedOutsideRange: outsideRange,
      sharedGlosses: collisions,
    },
    entries,
  };

  console.log("Vocabulary order");
  console.log(`  raw lines:          ${payload.stats.rawLines.toLocaleString("en")}`);
  console.log(`  Chinese tokens:     ${cjk.toLocaleString("en")}`);
  console.log(`  traditional folded: ${folded.toLocaleString("en")}`);
  console.log(`  distinct words:     ${counts.size.toLocaleString("en")}`);
  console.log(`  kept:               ${entries.length.toLocaleString("en")} (target ${options.target.toLocaleString("en")})`);
  console.log(`  dropped, no gloss:  ${withoutGloss.toLocaleString("en")}`);
  console.log(`  dropped, pointer:   ${unreadable.toLocaleString("en")}`);
  console.log(`  dropped, rare glyph: ${outsideRange.toLocaleString("en")}`);
  console.log(`  shared glosses:     ${collisions.toLocaleString("en")}`);
  console.log(`  deepest word:       ${entries[entries.length - 1]?.hanzi ?? "-"} at count ${entries[entries.length - 1]?.count ?? "-"}`);
  console.log(`  sha256:             ${digest}`);

  const thin = entries.filter((entry) => !entry.pinyin);
  if (thin.length > 0) {
    console.log(`  without pinyin:     ${thin.length} (e.g. ${thin.slice(0, 5).map((e) => e.hanzi).join(", ")})`);
  }

  if (options.dryRun) {
    console.log("\nDry run: nothing written.");
    return;
  }

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  console.log(`\nWrote ${path.relative(ROOT, OUT_PATH)}`);
}

try {
  main();
} catch (error) {
  console.error(`build:vocab-order failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
