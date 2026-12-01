/**
 * Reading a route's JSON body without turning a bad request into a crash.
 *
 * `await request.json()` throws on anything that is not JSON — a truncated
 * POST, a probe, a client bug — and an uncaught throw inside a route becomes a
 * 500. A malformed body is not a server failure, so every route that parses one
 * answers 400 instead.
 *
 * Only an object is returned. `null`, an array and a scalar all parse
 * successfully and then fail on the first property read, which is the same 500
 * with an extra step.
 */
export async function readJsonObject(
  request: Request,
): Promise<Record<string, unknown> | null> {
  let value: unknown;
  try {
    value = await request.json();
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}
