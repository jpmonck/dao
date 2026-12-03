'use client';

import { useState } from 'react';

import { FeedbackFlag } from '@/components/feedback/FeedbackFlag';
import { HistoryPanel, ReadinessPanel } from '@/components/exam/ExamPanels';
import { CalibrationExport } from '@/components/exam/CalibrationExport';

const BANDS = [1, 2, 3, 4, 5, 6] as const;

/**
 * One band at a time. Readiness is not pooled across bands, so the selector is
 * part of the honesty: HSK 3 attempts do not stand in for HSK 5.
 */
export function ExamHomePanels() {
  const [band, setBand] = useState<number>(1);

  return (
    <section aria-labelledby="progress-heading" className="mt-10 space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="progress-heading" className="text-sm font-semibold">
          Your attempts
        </h2>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Band for history">
          {BANDS.map((entry) => (
            <button
              key={entry}
              type="button"
              onClick={() => setBand(entry)}
              aria-pressed={entry === band}
              className={`rounded-chip border px-2.5 py-1 text-xs font-medium pointer-coarse:min-h-11 ${
                entry === band
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-muted-foreground hover:bg-secondary hover:text-foreground'
              }`}
            >
              HSK {entry}
            </button>
          ))}
        </div>
      </div>
      <ReadinessPanel band={band} />
      <HistoryPanel band={band} />
      <FeedbackFlag
        surface="exam"
        surfaceDetail={`exam home · HSK ${band}`}
        prompt={`Exam readiness and attempt history for HSK ${band}`}
        answer=""
        expected={null}
        label="Flag this panel"
      />
      <CalibrationExport />
    </section>
  );
}
