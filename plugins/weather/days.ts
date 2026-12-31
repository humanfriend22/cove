import type { RecordOf } from '@cove/sdk/builders';
import type { day } from './shapes.ts';

type Day = RecordOf<typeof day>;

export const sortDays = (days: Day[]) => days.toSorted((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));

// Days that have passed keep their temperature, so the last one that has it is today
export const findToday = (sorted: Day[]) => sorted.findLast(day => day.now !== null);

export const degrees = (value: number | null) => (value === null ? '–' : `${Math.round(value)}°`);
