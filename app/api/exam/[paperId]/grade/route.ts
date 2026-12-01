import { NextResponse } from "next/server";

import { readJsonBody } from "@/lib/api/request-body";

import { buildPaper, parsePaperId } from "@/lib/exam/paper";
import { gradeSubmission } from "@/lib/exam/grade";

/**
 * Mark a submitted mock paper.
 *
 *   POST /api/exam/hsk4-mock-a/grade
 *   { "paperId": "hsk4-mock-a",
 *     "responses": { "hsk4-mock-a.l.01": "2", "hsk4-mock-a.w.01": "你好" } }
 *
 * The body has to name the same paper as the route; a mismatched pair is a
 * client bug and is rejected rather than marked against a different key.
 *
 * The paper is recomposed from its id, so the answer key is on the server on
 * both sides of the request. Nothing is stored here: the browser owns the
 * attempt history, and grading is a pure function of the id and the responses.
 * That keeps an anonymous learner's result working with no account, and makes a
 * retried POST produce the same mark.
 *
 * A 401 is not an outcome this route can produce: the exam is content, and it
 * renders and works signed out.
 */
export const dynamic = "force-dynamic";

const MAX_RESPONSES = 500;

export async function POST(
  request: Request,
  context: { params: Promise<{ paperId: string }> },
) {
  const { paperId } = await context.params;
  if (!parsePaperId(paperId)) {
    return NextResponse.json({ error: "Unknown paper" }, { status: 404 });
  }

  const parsed = await readJsonBody(request);
  if (!parsed.ok) {
    if (parsed.reason === "too_large") {
      return NextResponse.json({ error: "Submission is too large" }, { status: 413 });
    }
    return NextResponse.json({ error: "Expected { paperId, responses }" }, { status: 400 });
  }

  const body = parsed.value;
  const claimedPaperId = body.paperId;
  if (typeof claimedPaperId !== "string" || claimedPaperId !== paperId) {
    return NextResponse.json({ error: "paperId does not match the route" }, { status: 400 });
  }
  const raw = body.responses;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return NextResponse.json({ error: "Expected { paperId, responses }" }, { status: 400 });
  }

  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > MAX_RESPONSES) {
    return NextResponse.json({ error: "Too many responses" }, { status: 413 });
  }

  const responses: Record<string, unknown> = {};
  for (const [id, value] of entries) {
    if (typeof value !== "string" && typeof value !== "number") continue;
    responses[id] = value;
  }

  const paper = buildPaper(paperId);
  const graded = gradeSubmission(paper, responses);

  return NextResponse.json(graded, {
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
