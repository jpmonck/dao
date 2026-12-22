/**
 * The official grammar list disambiguates homograph points with a digit after
 * the Chinese title (都1, 和1、对). That digit is an index, not part of the
 * pattern, so it is removed for display while the point id keeps the
 * distinction.
 */
export function grammarTitle(title: string): string {
  const stripped = title
    .replace(/(?<=\p{Script=Han})\d+/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  return stripped.length > 0 ? stripped : title;
}
