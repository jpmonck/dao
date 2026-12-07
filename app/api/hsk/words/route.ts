import { NextRequest, NextResponse } from "next/server";

import { HSK_BANDS, type HskBand } from "@/content/schema";
import { getWords } from "@/lib/content/load";
import { audioUrlForKey } from "@/lib/audio/manifest";

/**
 * A shallow slice of the syllabus for browser-only features (local review).
 * Meanings are capped so a 200-word page stays small; the full record is still
 * available at `/api/hsk/units/[unitId]` and the vocabulary pages.
 *
 *   GET /api/hsk/words?band=2&limit=40
 */
export const revalidate = 3600;

export function GET(req: NextRequest) {
  const bandRaw = Number(req.nextUrl.searchParams.get("band") ?? "1");
  const band = HSK_BANDS.includes(bandRaw as HskBand) ? (bandRaw as HskBand) : 1;
  const limitRaw = Number(req.nextUrl.searchParams.get("limit") ?? "40");
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.floor(limitRaw), 1), 200) : 40;
  const offsetRaw = Number(req.nextUrl.searchParams.get("offset") ?? "0");
  const offset = Number.isFinite(offsetRaw) ? Math.max(0, Math.floor(offsetRaw)) : 0;

  const words = getWords(band)
    .slice(offset, offset + limit)
    .map((word) => ({
      id: word.id,
      hanzi: word.hanzi,
      pinyin: word.pinyin,
      tones: word.tones,
      band: word.band,
      gloss: word.meanings[0] ?? "",
      unitId: word.unitId,
      // Every word has a studio clip, so the review deck can play the same voice
      // the lesson used instead of depending on the browser having one.
      audioUrl: audioUrlForKey(word.audioKey),
    }));

  return NextResponse.json(
    { band, offset, count: words.length, words },
    { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } },
  );
}
