#!/usr/bin/env node
/**
 * Condense full Unihan into a small file the character build can use.
 *
 *   pnpm unihan:condense [path/to/Unihan_directory]
 *
 * Unihan ships as ~79 MB of tab-separated files. We keep three fields per
 * character — total strokes (kTotalStrokes), Kangxi radical (kRSUnicode) and
 * the Mandarin reading (kMandarin) — which is all the character browser needs,
 * and write them as one compact JSON map.
 *
 * Only characters with a stroke count are kept, which is the practical set of
 * "characters a person can meet"; the point is coverage of real text, not of
 * every reserved code point.
 */

import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const OUT = path.join(ROOT, "content", "vendor", "unihan", "all-chars.json");

/**
 * Kangxi radicals 1-214, in order, so a `kRSUnicode` value can become a
 * character. Stored as one string and split per code point, because several of
 * these are outside the BMP and would be mangled by naive indexing.
 */
const RADICALS: string[] = [
  ..."一丨丶丿乙亅二亠人儿入八冂冖冫几凵刀力勹匕匚匸十卜卩厂厶又口囗土士夂夊夕大女子宀寸小尢尸屮山巛工己巾干幺广廴廾弋弓彐彡彳心戈戶手支攴文斗斤方无日曰月木欠止歹殳毋比毛氏气水火爪父爻爿片牙牛犬玄玉瓜瓦甘生用田疋疒癶白皮皿目矛矢石示禸禾穴立竹米糸缶网羊羽老而耒耳聿肉臣自至臼舌舛舟艮色艸虍虫血行衣襾見角言谷豆豕豸貝赤走足身車辛辰辵邑酉釆里金長門阜隶隹雨靑非面革韋韭音頁風飛食首香馬骨高髟鬥鬯鬲鬼魚鳥鹵鹿麥麻黃黍黑黹黽鼎鼓鼠鼻齊齒龍龜龠",
];

/** Radical chars where the Unihan radical differs from the display form. */
const RADICAL_DISPLAY: Record<string, string> = {
  戶: "户",
  見: "见",
  貝: "贝",
  車: "车",
  長: "长",
  門: "门",
  韋: "韦",
  頁: "页",
  風: "风",
  飛: "飞",
  食: "饣",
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
  靑: "青",
  言: "讠",
  金: "钅",
  糸: "纟",
  艸: "艹",
  辵: "辶",
};

function radicalFor(rs: string): string | null {
  const match = /^(\d+)(?:'|\.)/.exec(rs);
  if (!match) return null;
  const index = Number(match[1]);
  const raw = RADICALS[index - 1];
  if (!raw) return null;
  return RADICAL_DISPLAY[raw] ?? raw;
}

interface Entry {
  strokes?: number;
  radical?: string | null;
  mandarin?: string;
}

function parseFile(file: string, into: Map<string, Entry>) {
  if (!fs.existsSync(file)) return;
  const text = fs.readFileSync(file, "utf8");
  for (const line of text.split("\n")) {
    if (!line || line.startsWith("#")) continue;
    const tab1 = line.indexOf("\t");
    if (tab1 < 0) continue;
    const code = line.slice(0, tab1);
    const tab2 = line.indexOf("\t", tab1 + 1);
    if (tab2 < 0) continue;
    const field = line.slice(tab1 + 1, tab2);
    const value = line.slice(tab2 + 1).trim();
    if (!code.startsWith("U+")) continue;

    const codePoint = Number.parseInt(code.slice(2), 16);
    if (!Number.isFinite(codePoint)) continue;
    // Basic Multilingual Plane Han only: that is where every character a
    // learner will meet lives, and it keeps the file a few hundred KB.
    if (codePoint < 0x3400 || codePoint > 0x9fff) continue;
    const char = String.fromCodePoint(codePoint);
    const entry = into.get(char) ?? {};

    if (field === "kTotalStrokes") {
      const first = value.split(/\s+/)[0];
      const strokes = Number(first);
      if (Number.isFinite(strokes) && strokes > 0) entry.strokes = strokes;
    } else if (field === "kRSUnicode") {
      const first = value.split(/\s+/)[0];
      const radical = radicalFor(first);
      if (radical) entry.radical = radical;
    } else if (field === "kMandarin") {
      const first = value.split(/\s+/)[0];
      if (first) entry.mandarin = first.toLowerCase();
    }

    into.set(char, entry);
  }
}

function main() {
  const dir = process.argv[2] ?? process.env.UNIHAN_DIR ?? "/tmp/unihan";
  if (!fs.existsSync(dir)) {
    console.error(
      `Unihan directory not found: ${dir}\nDownload https://www.unicode.org/Public/UCD/latest/ucd/Unihan.zip and pass the extracted path.`,
    );
    process.exit(1);
  }

  const into = new Map<string, Entry>();
  for (const name of ["Unihan_IRGSources.txt", "Unihan_RadicalStrokeCounts.txt", "Unihan_Readings.txt"]) {
    parseFile(path.join(dir, name), into);
  }

  // Keep only characters that have a stroke count: that is the set a person can
  // actually be taught, and it drops several thousand reserved code points.
  const out: Record<string, { strokes: number; radical: string | null }> = {};
  for (const [char, entry] of into) {
    if (typeof entry.strokes !== "number") continue;
    out[char] = { strokes: entry.strokes, radical: entry.radical ?? null };
  }

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out));
  const size = fs.statSync(OUT).size;
  console.log(
    `unihan: ${Object.keys(out).length} characters with strokes/radical — ${(size / 1024).toFixed(0)} KB`,
  );
}

main();
