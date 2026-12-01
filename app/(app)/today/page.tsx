import type { Metadata } from "next";

import { TodayView, type TodayUnit } from "@/components/study/today-view";
import { HSK_BANDS, type HskBand } from "@/content/schema";
import { getUnits } from "@/lib/content/load";
import { displaySerif } from "@/lib/fonts/display";

export const metadata: Metadata = {
  title: "Today | Dao",
  description:
    "One session, start to finish: retrieval, a lesson, the day's practice, and a card that says what to do tomorrow. No account.",
};

/**
 * The session runner.
 *
 * The server's only job is the unit spine, which is static content it already
 * has. Everything that decides what today looks like — placement, completed
 * units, due cards, drill evidence — lives in the browser, so it is read there.
 * That is also why this page can stay account-free.
 */
export default function TodayPage() {
  const unitsByBand: Record<number, TodayUnit[]> = {};
  for (const band of HSK_BANDS) {
    unitsByBand[band] = getUnits(band).map((unit) => ({
      id: unit.id,
      title: unit.title,
      targetMinutes: unit.targetMinutes,
      band: unit.band as HskBand,
    }));
  }

  return (
    <main className={`min-h-surface bg-background text-text ${displaySerif.variable}`}>
      <TodayView unitsByBand={unitsByBand} defaultBand={1} />
    </main>
  );
}
