'use client';

import { useCallback, useState } from 'react';

import { buildId } from '@/lib/feedback/types';
import { readAttempts, type ExamAttempt } from '@/lib/exam/attempts';
import { buildPack, type CalibrationPack } from '@/lib/exam/pack';

/**
 * Export the calibration record — and nothing else.
 *
 * The exam gate is calibration on 100 completed mocks, and this browser can only
 * ever hold one learner's. Pooling is therefore the only route to the number,
 * and the only acceptable way to pool is for the learner to hand over a file:
 * there is no upload, no endpoint and no hidden request. The control says exactly
 * what goes into the file before it is written.
 *
 * The file is a browser download rather than a copy-to-clipboard block because
 * a month of sittings outgrows a text box, and because a download is a file the
 * learner can inspect before sending it anywhere.
 */

function filenameFor(pack: CalibrationPack): string {
  return `dao-exam-calibration-${pack.build.slice(0, 12).replace(/[^a-zA-Z0-9._-]/g, '')}-${pack.generated}.json`;
}

export function CalibrationExport() {
  const [written, setWritten] = useState<{ count: number; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const exportPack = useCallback(() => {
    setError(null);
    setWritten(null);

    let attempts: ExamAttempt[];
    try {
      attempts = readAttempts();
    } catch {
      setError('This browser refused to read its own storage, so there is nothing to export.');
      return;
    }

    const pack = buildPack(attempts, { build: buildId() });
    if (pack.entries.length === 0) {
      setError(
        'No completed mocks yet. The record is written from finished attempts, so finish one and this will have something to send.',
      );
      return;
    }

    const name = filenameFor(pack);
    try {
      const blob = new Blob([`${JSON.stringify(pack, null, 2)}\n`], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = name;
      anchor.rel = 'noopener';
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      // Revoking immediately can cancel the download in some browsers; one
      // turn of the event loop is enough and costs nothing.
      setTimeout(() => URL.revokeObjectURL(url), 0);
      setWritten({ count: pack.entries.length, name });
    } catch {
      setError('The download could not be started. Your record is still in this browser.');
    }
  }, []);

  return (
    <section
      aria-labelledby="calibration-export-heading"
      className="mt-10 border-t border-border pt-6"
    >
      <h2 id="calibration-export-heading" className="text-sm font-semibold">
        Help calibrate the readiness estimate
      </h2>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
        The estimate is honest about its sample size because it has not been calibrated on enough
        real sittings yet. One browser cannot supply them: reaching the target alone means about
        thirty hours of exam practice. So the record can be downloaded and pooled by whoever is
        running that calibration.
      </p>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
        The file holds, for each finished mock: the band, the date, the probability the panel had
        shown beforehand, and whether it was passed. It holds no account, no address, no answers,
        no free text and no attempt ids. Nothing is uploaded — it is written to your downloads
        folder and is only shared if you share it.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={exportPack}
          className="rounded-chip border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-secondary pointer-coarse:min-h-11"
        >
          Download calibration record
        </button>
        {written && (
          <p role="status" className="text-xs leading-relaxed text-muted-foreground">
            Wrote {written.count} finished mock{written.count === 1 ? '' : 's'} to{' '}
            <span className="font-mono">{written.name}</span>.
          </p>
        )}
        {error && (
          <p role="status" className="text-xs leading-relaxed text-warning">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
