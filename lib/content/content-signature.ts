import fs from "node:fs";
import path from "node:path";

/**
 * A cheap fingerprint of the authored content on disk, for development only.
 *
 * The spine and the dialogue packs are JSON read once and memoised per process,
 * which is right in production: they are immutable between builds. In
 * development it means `pnpm content:build` or an edited dialogue is invisible
 * until the server restarts, and the page you are staring at is quietly the
 * previous version. Stat-ing a handful of files per request costs microseconds
 * and makes an edit show up on the next reload.
 *
 * Returns 0 outside development so production keeps the pure memo.
 */
const WATCHED = ["content/generated", "content/dialogues", "content/vendor"];

export function contentSignature(): number {
  if (process.env.NODE_ENV === "production") return 0;
  let newest = 0;
  for (const relative of WATCHED) {
    const dir = path.join(process.cwd(), relative);
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir)) {
      if (!entry.endsWith(".json")) continue;
      const stat = fs.statSync(path.join(dir, entry), { throwIfNoEntry: false });
      if (stat && stat.mtimeMs > newest) newest = stat.mtimeMs;
    }
  }
  return newest;
}
