/**
 * Deterministic weekly availability for the simulated tutor roster.
 *
 * Schedule rules, all fixed at module load:
 * - A teaching block is six hours. Each tutor works six blocks per week.
 * - Every day is tiled by four primary blocks, so at least one tutor is
 *   scheduled at every hour.
 * - Eight extra blocks overlap a primary block. They keep each tutor at six
 *   blocks and create the only hours where a slot may be booked or a class.
 * - At most two tutors are scheduled in the same hour, so at most two can be
 *   open at once.
 * - A single-covered hour is always open, which guarantees that a learner never
 *   sees an empty hour.
 *
 * Which primary tutor takes which shift, and which overlapping slots are booked
 * or class, come from a stable hash of tutorId + dayOfWeek (+ hour). No random
 * number generator and no clock is read here. Dates are read in the local
 * calendar of the Date that is passed in.
 */

import { TUTOR_ROSTER, type Tutor } from './roster';

export type SlotKind = 'open' | 'booked' | 'class';

export interface Availability {
  start: Date;
  end: Date;
  kind: SlotKind;
}

const BLOCK_HOURS = 6;
const BASE_SHIFTS_PER_DAY = 4;
const MAX_OPEN_TUTORS = 2;
const SEARCH_DAYS = 14;

interface PlannedBlock {
  tutorId: string;
  startHour: number;
}

interface ExtraBlock extends PlannedBlock {
  day: number;
}

/**
 * Eight overlapping blocks. Each tutor's base rotation gives four or five
 * blocks; these extras bring every tutor to six blocks per week.
 */
const EXTRA_BLOCKS: readonly ExtraBlock[] = [
  { tutorId: 'gu-zhiyuan', day: 0, startHour: 12 },
  { tutorId: 'he-rui', day: 0, startHour: 18 },
  { tutorId: 'shen-yin', day: 1, startHour: 0 },
  { tutorId: 'lu-chen', day: 2, startHour: 6 },
  { tutorId: 'zhao-jingsheng', day: 3, startHour: 12 },
  { tutorId: 'lin-jiarong', day: 4, startHour: 18 },
  { tutorId: 'gu-zhiyuan', day: 6, startHour: 12 },
  { tutorId: 'he-rui', day: 6, startHour: 18 },
];

function hash32(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function slotKey(tutorId: string, hour: number): string {
  return `${tutorId}:${hour}`;
}

function baseBlocksForDay(day: number): PlannedBlock[] {
  const rosterSize = TUTOR_ROSTER.length;
  const selected = Array.from(
    { length: BASE_SHIFTS_PER_DAY },
    (_, offset) => (day + offset) % rosterSize,
  );

  // A per-day permutation of the four selected tutors, derived from
  // tutorId + dayOfWeek. The set is unchanged, so coverage is unchanged.
  const ordered = [...selected].sort((left, right) => {
    const leftId = TUTOR_ROSTER[left].id;
    const rightId = TUTOR_ROSTER[right].id;
    const leftHash = hash32(`${leftId}#${day}`);
    const rightHash = hash32(`${rightId}#${day}`);
    return leftHash - rightHash || left - right;
  });

  return ordered.map((tutorIndex, shift) => ({
    tutorId: TUTOR_ROSTER[tutorIndex].id,
    startHour: shift * BLOCK_HOURS,
  }));
}

function blocksForDay(day: number): PlannedBlock[] {
  const extras = EXTRA_BLOCKS.filter((block) => block.day === day).map(
    ({ tutorId, startHour }) => ({ tutorId, startHour }),
  );
  return [...baseBlocksForDay(day), ...extras];
}

function scheduledByHour(day: number): Map<number, string[]> {
  const byHour = new Map<number, string[]>();

  for (const block of blocksForDay(day)) {
    for (let offset = 0; offset < BLOCK_HOURS; offset += 1) {
      const hour = block.startHour + offset;
      const existing = byHour.get(hour);
      if (existing) {
        existing.push(block.tutorId);
      } else {
        byHour.set(hour, [block.tutorId]);
      }
    }
  }

  return byHour;
}

function kindFromHash(tutorId: string, day: number, hour: number): SlotKind {
  const roll = hash32(`${tutorId}#${day}#${hour}#slot`) % 100;
  if (roll < 62) return 'open';
  if (roll < 81) return 'booked';
  return 'class';
}

/**
 * Decide the kind of every scheduled slot for a weekday. Single-covered hours
 * are always open. In a two-tutor hour the hash may take one tutor off the
 * desk, but never both.
 */
function plannedKinds(day: number): Map<string, SlotKind> {
  const kinds = new Map<string, SlotKind>();

  for (const [hour, tutorIds] of scheduledByHour(day)) {
    if (tutorIds.length === 1) {
      kinds.set(slotKey(tutorIds[0], hour), 'open');
      continue;
    }

    // The schedule invariant is one or two tutors per hour.
    const sorted = [...tutorIds].sort();
    const first = sorted[0];
    const second = sorted[1];
    const firstKind = kindFromHash(first, day, hour);
    const secondKind = kindFromHash(second, day, hour);

    if (firstKind !== 'open' && secondKind !== 'open') {
      kinds.set(slotKey(first, hour), 'open');
      kinds.set(slotKey(second, hour), secondKind);
    } else {
      kinds.set(slotKey(first, hour), firstKind);
      kinds.set(slotKey(second, hour), secondKind);
    }
  }

  return kinds;
}

function plannedSlotsForDate(
  day: number,
  year: number,
  month: number,
  date: number,
): Map<string, Availability[]> {
  const kinds = plannedKinds(day);
  const slotsByTutor = new Map<string, Availability[]>();

  for (const block of blocksForDay(day)) {
    const slots = slotsByTutor.get(block.tutorId) ?? [];

    for (let offset = 0; offset < BLOCK_HOURS; offset += 1) {
      const hour = block.startHour + offset;
      slots.push({
        start: new Date(year, month, date, hour),
        end: new Date(year, month, date, hour + 1),
        kind: kinds.get(slotKey(block.tutorId, hour)) ?? 'open',
      });
    }

    slotsByTutor.set(block.tutorId, slots);
  }

  return slotsByTutor;
}

/**
 * Slots for one tutor on one calendar day, in the local time of `date`.
 * Returns an empty array when the tutor is not scheduled that day.
 */
export function availabilityFor(
  tutorId: string,
  date: Date,
): Availability[] {
  if (Number.isNaN(date.getTime())) return [];

  const day = date.getDay();
  const slots =
    plannedSlotsForDate(
      day,
      date.getFullYear(),
      date.getMonth(),
      date.getDate(),
    ).get(tutorId) ?? [];

  return [...slots].sort(
    (left, right) => left.start.getTime() - right.start.getTime(),
  );
}

/**
 * Start of the first open slot at or after `from`. If `from` is already inside
 * an open slot, returns `from` so the caller can treat the tutor as available
 * now. Searches up to fourteen days ahead.
 */
export function nextOpenSlot(tutorId: string, from: Date): Date | null {
  if (Number.isNaN(from.getTime())) return null;

  const startOfDay = new Date(
    from.getFullYear(),
    from.getMonth(),
    from.getDate(),
  );

  for (let offset = 0; offset < SEARCH_DAYS; offset += 1) {
    const day = new Date(
      startOfDay.getFullYear(),
      startOfDay.getMonth(),
      startOfDay.getDate() + offset,
    );
    const slots = availabilityFor(tutorId, day);

    for (const slot of slots) {
      if (slot.kind !== 'open') continue;
      if (slot.end.getTime() <= from.getTime()) continue;
      return slot.start.getTime() > from.getTime() ? slot.start : from;
    }
  }

  return null;
}

export function isOpenAt(tutorId: string, at: Date): boolean {
  if (Number.isNaN(at.getTime())) return false;

  return availabilityFor(tutorId, at).some(
    (slot) =>
      slot.kind === 'open' &&
      slot.start.getTime() <= at.getTime() &&
      at.getTime() < slot.end.getTime(),
  );
}

export function openTutorsAt(at: Date): Tutor[] {
  return TUTOR_ROSTER.filter((tutor) => isOpenAt(tutor.id, at));
}

/** Kept in the module so the schedule rules are testable without a clock. */
export const AVAILABILITY_RULES = {
  blockHours: BLOCK_HOURS,
  baseShiftsPerDay: BASE_SHIFTS_PER_DAY,
  maxOpenTutors: MAX_OPEN_TUTORS,
  blocksPerTutorPerWeek: 6,
} as const;
