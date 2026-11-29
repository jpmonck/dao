import { cn } from '@/lib/utils';
import type { Availability, SlotKind } from '@/lib/tutors/availability';

const KIND_ORDER: readonly SlotKind[] = ['open', 'booked', 'class'];

const KIND_LABEL: Record<SlotKind, string> = {
  open: 'Open',
  booked: 'Booked',
  class: 'Class',
};

const KIND_STYLE: Record<SlotKind, string> = {
  open: 'border-primary/40 bg-primary/10 text-foreground',
  booked: 'border-dashed border-border bg-muted text-muted-foreground',
  class: 'border-foreground/30 bg-secondary text-foreground',
};

function formatClock(value: Date): string {
  const hours = value.getHours();
  const minutes = value.getMinutes();
  const suffix = hours < 12 ? 'am' : 'pm';
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;

  if (minutes === 0) return `${hour12} ${suffix}`;
  return `${hour12}:${String(minutes).padStart(2, '0')} ${suffix}`;
}

function formatNextOpen(value: Date): string {
  const day = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(value);

  return `${day} at ${formatClock(value)}`;
}

interface AvailabilityStripProps {
  tutorName: string;
  dateLabel: string;
  slots: Availability[];
  nextOpen: Date | null;
}

export function AvailabilityStrip({
  tutorName,
  dateLabel,
  slots,
  nextOpen,
}: AvailabilityStripProps) {
  const openCount = slots.filter((slot) => slot.kind === 'open').length;
  const first = slots[0];
  const last = slots[slots.length - 1];
  const range =
    first && last
      ? `${formatClock(first.start)} to ${formatClock(last.end)}`
      : null;

  return (
    <section
      aria-label={`Availability for ${tutorName} on ${dateLabel}`}
      className="space-y-2"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <h3 className="text-xs font-semibold">Availability today</h3>
        {range ? (
          <p className="text-[11px] tabular-nums text-muted-foreground">
            {range}
          </p>
        ) : null}
      </div>

      {slots.length === 0 ? (
        <p className="text-xs leading-relaxed text-muted-foreground">
          No sessions scheduled today.
          {nextOpen
            ? ` Next open ${formatNextOpen(nextOpen)}.`
            : ' No open sessions in the next two weeks.'}
        </p>
      ) : (
        <>
          <ul className="flex gap-1" aria-label={`${tutorName} slots`}>
            {slots.map((slot) => {
              const readable = `${formatClock(slot.start)} to ${formatClock(
                slot.end,
              )}, ${KIND_LABEL[slot.kind]}`;

              return (
                <li
                  key={slot.start.toISOString()}
                  aria-label={readable}
                  className="min-w-0 flex-1"
                >
                  <div
                    aria-hidden="true"
                    className={cn(
                      'flex h-6 items-center justify-center rounded-chip border px-1',
                      KIND_STYLE[slot.kind],
                    )}
                  >
                    <span className="truncate text-[9px] font-medium leading-none">
                      {KIND_LABEL[slot.kind]}
                    </span>
                  </div>
                  <p
                    aria-hidden="true"
                    className="mt-1 truncate text-[10px] leading-tight tabular-nums text-muted-foreground"
                  >
                    {formatClock(slot.start)}
                  </p>
                </li>
              );
            })}
          </ul>

          <p className="text-[11px] leading-relaxed text-muted-foreground">
            {openCount === 0
              ? nextOpen
                ? `No open slots today. Next open ${formatNextOpen(nextOpen)}.`
                : 'No open slots in the next two weeks.'
              : `${openCount} of ${slots.length} ${
                  slots.length === 1 ? 'slot' : 'slots'
                } open.`}
          </p>
        </>
      )}

      <ul
        className="flex flex-wrap gap-x-3 gap-y-1"
        aria-label="Availability legend"
      >
        {KIND_ORDER.map((kind) => (
          <li
            key={kind}
            className="flex items-center gap-1.5 text-[10px] text-muted-foreground"
          >
            <span
              aria-hidden="true"
              className={cn(
                'inline-block size-2.5 rounded-[2px] border',
                KIND_STYLE[kind],
              )}
            />
            {KIND_LABEL[kind]}
          </li>
        ))}
      </ul>

      <p className="text-[11px] leading-relaxed text-muted-foreground">
        Open slots can be booked. Booked and class slots cannot.
      </p>
    </section>
  );
}
