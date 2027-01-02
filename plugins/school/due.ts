import { createSubscriber } from 'svelte/reactivity';
import type { Assignment, ClassEvent, ModuleRecord, Task } from './classes.ts';

const DAY_MS = 86_400_000;

const everyMinute = createSubscriber(update => {
  const timer = setInterval(update, 60_000);
  return () => clearInterval(timer);
});

// Read in a $derived, it stays right on what is open for days
export function readNow() {
  everyMinute();
  return new Date();
}

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const weekdayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'long' });
const dayFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const longDayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

// The source says so, and then the user cannot change it
export const isDoneBySource = ({ submittedAt, score, grade, excused }: Assignment) =>
  submittedAt !== null || score !== null || grade !== null || excused === true;

export const isDone = (record: Assignment) => record.done === true || isDoneBySource(record);

export const isMissing = (record: Assignment) => record.missing === true && !isDone(record);

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

// Rounded, since a day is an hour shorter or longer when summer time starts or ends
export const countDaysUntil = (due: string, now: Date) =>
  Math.round((startOfDay(new Date(due)) - startOfDay(now)) / DAY_MS);

// Weeks start on Sunday
const countDaysLeftInWeek = (now: Date) => 6 - now.getDay();

// Without a due date at the end
export const byDue = (a: Task, b: Task) => {
  if (a.record.due === null || b.record.due === null)
    return Number(a.record.due === null) - Number(b.record.due === null);
  return Date.parse(a.record.due) - Date.parse(b.record.due);
};

export const byLatest = (a: Task, b: Task) => {
  if (a.record.due === null || b.record.due === null) return byDue(a, b);
  return byDue(b, a);
};

function findGroup(days: number, now: Date) {
  const daysLeft = countDaysLeftInWeek(now);
  // Not called missing by its source, such as an exam without a score yet
  if (days < 0) return 'Past due';
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days <= daysLeft) return 'This week';
  if (days <= daysLeft + 7) return 'Next week';
  return 'Later';
}

const GROUPS = ['Missing', 'Past due', 'Today', 'Tomorrow', 'This week', 'Next week', 'Later', 'No due date'] as const;

type GroupLabel = (typeof GROUPS)[number];

export interface Group<T> {
  label: GroupLabel;
  entries: T[];
}

function group<T>(entries: readonly T[], findLabel: (entry: T) => GroupLabel): Group<T>[] {
  const groups = Map.groupBy(entries, findLabel);
  return GROUPS.flatMap(label => {
    const found = groups.get(label);
    return found ? [{ label, entries: found }] : [];
  });
}

// For those that are not done
export const groupByDue = (tasks: readonly Task[], now: Date) =>
  group([...tasks].sort(byDue), ({ record }) => {
    if (isMissing(record)) return 'Missing';
    return record.due === null ? 'No due date' : findGroup(countDaysUntil(record.due, now), now);
  });

export const isPast = ({ until }: ClassEvent, now: Date) => countDaysUntil(until, now) < 0;

// For those that are not past. What started before today and goes on is in Today
export const groupByDay = (events: readonly ClassEvent[], now: Date) =>
  group(events, ({ date }) => findGroup(Math.max(0, countDaysUntil(date, now)), now));

// How long an item is new after its source had it for the first time
const NEW_DAYS = 3;
export const isNew = (addedAt: string | null, now: Date) =>
  addedAt !== null && now.getTime() - Date.parse(addedAt) < NEW_DAYS * DAY_MS;

export const isLocked = ({ unlockAt }: ModuleRecord, now: Date) =>
  unlockAt !== null && Date.parse(unlockAt) > now.getTime();

// Nearly everything is due at 11:59 PM, so it is not worth showing
function describeTime(due: string) {
  const date = new Date(due);
  return date.getHours() === 23 && date.getMinutes() === 59 ? '' : timeFormat.format(date);
}

// Today, Tomorrow, a weekday for the rest of this week, and otherwise "Jan 19"
export function describeDay(due: string | null, now: Date) {
  if (due === null) return '';
  const days = countDaysUntil(due, now);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  const isThisWeek = days > 1 && days <= countDaysLeftInWeek(now);
  return (isThisWeek ? weekdayFormat : dayFormat).format(new Date(due));
}

// In a group, whose label already says Today or Tomorrow
export function describeDue(due: string | null, now: Date, isAllDay = false) {
  if (due === null) return '';
  const days = countDaysUntil(due, now);
  if (days !== 0 && days !== 1) return describeDay(due, now);
  return isAllDay ? '' : describeTime(due);
}

// Such as "Friday, January 8, 10:00 AM"
export function describeFully(due: string, now: Date, isAllDay = false) {
  const days = countDaysUntil(due, now);
  const day = days === 0 || days === 1 ? describeDay(due, now) : longDayFormat.format(new Date(due));
  return [day, isAllDay ? '' : describeTime(due)].filter(Boolean).join(', ');
}
