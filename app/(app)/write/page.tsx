import type { Metadata } from "next";

import { WritingSession } from "@/components/writing/WritingSession";
import { listWritingCharacters } from "@/lib/content/load";
import { displaySerif } from "@/lib/fonts/display";
import { MotionProvider } from "@/components/motion/motion-provider";

export const metadata: Metadata = {
  title: "Writing",
  description:
    "Write the 1,200 characters the HSK syllabus requires by hand, in course order, from memory — scored on shape, not stroke order.",
};

export default function WritePage() {
  const items = listWritingCharacters();
  const bands = [...new Set(items.map((item) => item.band))].sort((a, b) => a - b);

  return (
    <MotionProvider>
      <div className={`min-h-surface bg-background ${displaySerif.variable}`}>
        <div className="container mx-auto max-w-3xl px-4 py-8">
          <header className="mb-6">
            <h1 className="font-display text-display">Writing</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              The {items.length} characters the HSK syllabus requires by hand, across bands {bands[0]}–
              {bands[bands.length - 1]}. Each one is written from memory and checked against its shape. Stroke order is
              not graded: this compares the form you produced, nothing more.
            </p>
          </header>
          <WritingSession items={items} />
        </div>
      </div>
    </MotionProvider>
  );
}
