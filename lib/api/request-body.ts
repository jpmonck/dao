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
 *
 * ## The size ceiling
 *
 * `request.json()` buffers the whole body before it can reject it, so one
 * anonymous POST of a few hundred megabytes costs the function its memory
 * before any route validation runs. The anonymous endpoints here reach paid
 * models, and a script does not need a valid field to be expensive. The reader
 * below counts bytes as they arrive and cancels the stream at the ceiling, so
 * "too large" is decided while the body is still small.
 *
 * 256 KiB is far above the largest legitimate body (a 500-item exam submission
 * is tens of kilobytes) and far below anything that threatens the process.
 */

export const MAX_BODY_BYTES = 256 * 1024;

export type JsonBodyResult =
  | { ok: true; value: Record<string, unknown> }
  | { ok: false; reason: "invalid" | "too_large" };

async function readCapped(request: Request): Promise<string | null> {
  const declared = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return null;

  const body = request.body;
  if (!body) return "";

  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > MAX_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}

/**
 * The body as a JSON object, with the reason it was refused. A route that
 * wants to answer `413` for an oversized body needs the difference; a route
 * that treats both as "bad request" can keep using `readJsonObject`.
 */
export async function readJsonBody(request: Request): Promise<JsonBodyResult> {
  const text = await readCapped(request);
  if (text === null) return { ok: false, reason: "too_large" };

  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, reason: "invalid" };
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok: false, reason: "invalid" };
  }
  return { ok: true, value: value as Record<string, unknown> };
}

/** The same read, collapsed to "object or nothing" for existing callers. */
export async function readJsonObject(
  request: Request,
): Promise<Record<string, unknown> | null> {
  const result = await readJsonBody(request);
  return result.ok ? result.value : null;
}
