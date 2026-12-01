import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { MainNav } from "@/components/layout/main-nav";
import { TutorSessionChat } from "@/components/tutors/TutorSessionChat";
import type { HskBand } from "@/content/schema";
import {
  getGrammarForUnit,
  getUnit,
  getUnits,
  getWordsForUnit,
} from "@/lib/content/load";
import { getDialogue } from "@/lib/content/dialogues";
import { getTutor } from "@/lib/tutors/roster";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Tutor session | Dao",
  description: "A scripted tutor session grounded in the HSK unit you are on.",
};

/** Pick the unit a tutor would actually teach this learner next. */
function resolveUnit(tutorBand: { min: number; max: number }, requested: string | null) {
  if (requested) {
    const unit = getUnit(requested);
    if (unit) return unit;
  }
  const band = Math.min(Math.max(tutorBand.min, 1), 7);
  const units = getUnits(band as HskBand);
  return units[0] ?? null;
}

export default async function TutorSessionPage({
  params,
  searchParams,
}: {
  params: Promise<{ tutorId: string }>;
  searchParams: Promise<{ unit?: string; seed?: string }>;
}) {
  const { tutorId } = await params;
  const { unit: unitQuery, seed: seedQuery } = await searchParams;

  const tutor = getTutor(tutorId);
  if (!tutor) notFound();

  const unit = resolveUnit(tutor.band, unitQuery ?? null);
  if (!unit) notFound();

  const seedRaw = Number(seedQuery ?? "1");
  const seed = Number.isFinite(seedRaw) ? Math.floor(seedRaw) : 1;

  return (
    <main className="min-h-screen bg-background text-foreground">
      <MainNav />
      <TutorSessionChat
        tutor={tutor}
        unit={unit}
        words={getWordsForUnit(unit.id)}
        grammar={getGrammarForUnit(unit.id)}
        dialogue={getDialogue(unit.id)}
        seed={seed}
      />

      <div className="mx-auto w-full max-w-3xl px-4 pb-10 sm:px-6">
        <p className="text-xs leading-relaxed text-muted-foreground">
          {tutor.displayName} is a simulated persona, not a real teacher, and this session is scripted
          from the HSK corpus rather than generated.{" "}
          <Link href={`/hsk/${unit.band === 7 ? "7-9" : unit.band}`} className="underline underline-offset-4">
            Change band
          </Link>
        </p>
      </div>
    </main>
  );
}
