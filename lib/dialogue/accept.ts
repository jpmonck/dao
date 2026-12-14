/**
 * What an answer to an authored dialogue line may look like.
 *
 * Shared by the two places a learner answers a dialogue line: the speaking loop
 * (built on the server) and a scripted tutor session (graded in the browser).
 * Both need the same rules, because a reply that counts in one place must not
 * be marked wrong in the other:
 *
 *  - a clause prefix of the authored line is still a complete reply
 *    ("是，我是学生" for "是，我是学生。你好！");
 *  - a name question accepts any name after 我叫 or 我姓.
 *
 * Pure and client-safe: no fs and no content loading, so the tutor session can
 * import it without pulling the server modules into the bundle.
 */

const PUNCTUATION = /[\s，。！？、；：""''（）《》〈〉…—·,\.!\?;:'"()\[\]{}\-]/g;
const CLAUSE = /[，。！？、；：""''（）《》〈〉…—!?,;:]/;

/** Same punctuation-free removal the speaking plan uses for content length. */
export function dialogueContent(text: string): string {
  return text.replace(PUNCTUATION, "");
}

export function dialogueContentLength(text: string): number {
  return [...dialogueContent(text)].length;
}

/** Prefixes of the authored answer that are still a complete reply. */
export function acceptsFor(expectedHanzi: string): string[] {
  const full = dialogueContent(expectedHanzi);
  const clauses = expectedHanzi
    .split(CLAUSE)
    .map((clause) => dialogueContent(clause))
    .filter((clause) => clause.length > 0);

  const accepts: string[] = [];
  for (let index = 1; index < clauses.length; index += 1) {
    const prefix = clauses.slice(0, index).join("");
    if (prefix.length >= 3 && prefix.length < full.length) accepts.push(prefix);
  }
  return [...new Set(accepts)];
}

/** "我叫…" and "我姓…" are name slots: any name after them is an answer. */
export function namePrefix(expectedHanzi: string): string | null {
  const text = dialogueContent(expectedHanzi);
  for (const prefix of ["我叫", "我姓"]) {
    if (text.startsWith(prefix)) return prefix;
  }
  return null;
}
