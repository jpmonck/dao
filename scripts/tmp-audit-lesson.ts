import { getLessonScript, getUnit, getWordsForUnit } from "@/lib/content/load";

for (let i = 1; i <= 8; i += 1) {
  const id = `hsk1-u00${i}`;
  const unit = getUnit(id);
  if (!unit) {
    console.log(`MISSING ${id}`);
    continue;
  }
  const built = getLessonScript(id)!;
  const script = built.script;
  console.log(`\n===== ${id} | ${unit.title} | ${getWordsForUnit(id).length} words | ${script.totalMs / 60000} min`);
  for (const seg of script.segments) {
    const prompt = seg.prompt ?? "";
    const answer = seg.expect?.answer ?? "";
    const kind = seg.kind.padEnd(9);
    const speak = seg.speak ? `${seg.speak.lang}:${seg.speak.text}` : "";
    console.log(`[${kind}] ${seg.section} | ${prompt} ${answer ? `=> ${answer}` : ""} | ${speak}`);
  }
}
