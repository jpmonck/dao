/**
 * The official grammar list disambiguates homograph points with a digit after
 * the Chinese title (都1, 和1、对). That digit is an index, not part of the
 * pattern, so it is removed for display while the point id keeps the
 * distinction.
 */
export function grammarTitle(title: string): string {
  const segments = title
    .split("、")
    .map((part) => part.replace(/(?<=\p{Script=Han})\d+/gu, "").trim())
    .filter(Boolean);
  const unique = [...new Set(segments)];
  const stripped = unique.join("、").replace(/\s+/g, " ").trim();
  return stripped.length > 0 ? stripped : title;
}
