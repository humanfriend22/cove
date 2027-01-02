// Days as text, such as "2027-01-12", in the user's own time zone. As text they can be compared
import { createSubscriber } from 'svelte/reactivity';

export type Day = string;

export function toDay(date: Date): Day {
  const parts = [date.getFullYear(), date.getMonth() + 1, date.getDate()];
  return parts.map(part => String(part).padStart(2, '0')).join('-');
}

const everyMinute = createSubscriber(update => {
  const timer = setInterval(update, 60_000);
  return () => clearInterval(timer);
});

// Read in a $derived, it stays right after midnight
export function readToday() {
  everyMinute();
  return toDay(new Date());
}

// Without a time it would be read as UTC, and could be the day before
export const toDate = (day: Day) => new Date(`${day}T00:00`);

export const isDay = (text: string) => /^\d{4}-\d{2}-\d{2}$/.test(text) && toDay(toDate(text)) === text;

// By the calendar and not in hours, since a day is an hour shorter or longer when summer time starts or ends
export function addDays(day: Day, count: number) {
  const date = toDate(day);
  date.setDate(date.getDate() + count);
  return toDay(date);
}

export const isSameMonth = (a: Day, b: Day) => a.slice(0, 7) === b.slice(0, 7);

const startOfMonth = (day: Day): Day => `${day.slice(0, 7)}-01`;

// The first day of a month before or after this one
export function addMonths(day: Day, count: number) {
  const date = toDate(startOfMonth(day));
  date.setMonth(date.getMonth() + count);
  return toDay(date);
}

export const listDays = (first: Day, count: number) =>
  Array.from({ length: count }, (_, index) => addDays(first, index));

// Weeks start on Sunday
export const listWeek = (day: Day) => listDays(addDays(day, -toDate(day).getDay()), 7);

export function listWeeks(day: Day) {
  const weeks = [listWeek(startOfMonth(day))];
  for (let next = addDays(weeks[0]![0]!, 7); isSameMonth(next, day); next = addDays(next, 7))
    weeks.push(listWeek(next));
  return weeks;
}

const write = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat(undefined, options);
  return (day: Day) => format.format(toDate(day));
};

export const describeDay = write({ weekday: 'long', month: 'long', day: 'numeric' });
export const describeWeekday = write({ weekday: 'short' });
export const describeMonth = write({ month: 'long', year: 'numeric' });
export const describeShortDay = write({ weekday: 'short', month: 'short', day: 'numeric' });
export const describeShortDate = write({ month: 'short', day: 'numeric' });
const describeDate = write({ month: 'long', day: 'numeric' });

export const numberOf = (day: Day) => Number(day.slice(-2));

// Such as "January 10 to 16"
export const describeDays = (first: Day, last: Day) =>
  `${describeDate(first)} to ${isSameMonth(first, last) ? numberOf(last) : describeDate(last)}`;
