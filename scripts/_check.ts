import fs from "node:fs";
import path from "node:path";
import grammar from "@/content/generated/grammar.json";
import units from "@/content/generated/units.json";
import words from "@/content/generated/words.json";
import { usesOnlyMetVocabulary } from "@/lib/audio/build-lesson";

const overlay = JSON.parse(fs.readFileSync(path.join("content/vendor/grammar-examples-in-band.json"), "utf8"));
const byId = new Map((words as any[]).map((w) => [w.id, w]));
const byGid = new Map((grammar as any[]).map((g) => [g.id, g]));
const unitOrder = (units as any[]).slice().sort((a, b) => a.band - b.band || a.index - b.index);

const firstUnit = new Map<string, string>();
const seenAt = new Map<string, Set<string>>();
const seen: string[] = [];
for (const unit of unitOrder) {
  for (const id of unit.wordIds) { const w = byId.get(id); if (w) seen.push(w.hanzi); }
  for (const gid of unit.grammarIds) {
    if (firstUnit.has(gid)) continue;
    firstUnit.set(gid, unit.id);
    const chars = new Set<string>();
    for (const hanzi of seen) for (const c of hanzi) chars.add(c);
    seenAt.set(gid, chars);
  }
}
let bad = 0;
for (const [gid, list] of Object.entries(overlay) as Array<[string, Array<{ zh: string }>]>) {
  const met = seenAt.get(gid);
  if (gid === "g106") console.log("debug g106", firstUnit.get(gid), met!.has("校"), [...met!].length);
  for (const item of list) {
    const chars = [...item.zh].filter((c) => /\p{Script=Han}/u.test(c));
    const missing = [...new Set(chars.filter((c) => !met!.has(c)))];
    if (missing.length) { bad += 1; console.log(gid, firstUnit.get(gid), item.zh, "MISSING", missing.join("")); }
  }
}
console.log(bad === 0 ? "all in band" : `${bad} out of band`);
