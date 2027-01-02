import type { RecordOf } from '@cove/sdk/builders';
import type { LiveRecords } from '@cove/sdk/client';
import { describeDays, describeShortDate, toDate, toDay, type Day } from './days.ts';
import type { event, Long } from './shapes.ts';

export type Collection = LiveRecords<typeof event>;
type EventRecord = RecordOf<typeof event>;

export interface CalendarItem {
  // Unlike the id of its record, the only one: "c_85ea8981:7"
  key: string;
  title: string;
  collection: Collection;
  // The names of other collections that have it too
  alsoIn: string[];
  record: EventRecord;
  // The first and the last day, which are often the same
  day: Day;
  lastDay: Day;
  // Null when it takes whole days
  start: Date | null;
  end: Date | null;
  // Whether it is something to do, and not something that happens
  isTask: boolean;
  isDone: boolean;
  // The source says so, and then the user cannot change it
  isDoneBySource: boolean;
  isMissing: boolean;
  text: string | null;
  link: string | null;
}

const DAY_MS = 86_400_000;

const isMidnight = (date: Date) => date.getHours() === 0 && date.getMinutes() === 0;

function readTime({ date, day, end: endText }: EventRecord) {
  const first = date ? new Date(date) : day ? toDate(day) : undefined;
  if (!first) return;
  const end = endText && Date.parse(endText) > first.getTime() ? new Date(endText) : null;
  // From midnight to midnight is how some sources save whole days
  const isWhole = !date || (end !== null && isMidnight(first) && isMidnight(end));
  // What goes on after midnight, but is shorter than a day, is only on the day it starts
  const isLong = end !== null && end.getTime() - first.getTime() >= DAY_MS;
  return {
    day: toDay(first),
    // An end at midnight is the end of the day before
    lastDay: isLong ? toDay(new Date(end.getTime() - 1)) : toDay(first),
    start: isWhole ? null : first,
    end: isWhole ? null : end,
  };
}

// An unmatched field is undefined, though its type says null
function readItem(collection: Collection, record: EventRecord): CalendarItem | undefined {
  const time = readTime(record);
  if (!record.title || !time) return;
  const isDoneBySource = record.finished != null || record.score != null || record.excused === true;
  const isDone = record.done === true || isDoneBySource;
  return {
    key: `${collection.id}:${record.id}`,
    title: record.title,
    collection,
    alsoIn: [],
    record,
    ...time,
    isTask: collection.fields.includes('done'),
    isDone,
    isDoneBySource,
    isMissing: record.missing === true && !isDone,
    text: record.text ?? null,
    link: record.link ?? null,
  };
}

// The same thing from two collections, such as an email about a quiz, is there once. It must have the same link on the
// same day. A teacher may use one link for all homework, so when a collection has it twice that day nothing is hidden
function mergeSame(items: readonly CalendarItem[]): CalendarItem[] {
  const groups = Map.groupBy(items, ({ key, link, day }) => (link ? `${day} ${link}` : key));
  return [...groups.values()].flatMap(same => {
    const collections = new Set(same.map(({ collection }) => collection.id));
    if (same.length === 1 || collections.size < same.length) return same;
    // The one that can be ticked, or else the first
    const shown = same.find(({ isTask }) => isTask) ?? same[0]!;
    const others = same.filter(item => item !== shown);
    return [{ ...shown, alsoIn: others.map(({ collection }) => collection.label) }];
  });
}

const lengthOf = ({ day, lastDay }: CalendarItem) => Date.parse(lastDay) - Date.parse(day);

// What lasts several days first, the longest before the others, then what takes the whole day, then by time
const byTime = (a: CalendarItem, b: CalendarItem) =>
  lengthOf(b) - lengthOf(a) || (a.start?.getTime() ?? 0) - (b.start?.getTime() ?? 0);

// The same collection can be in the settings twice
export const distinct = (collections: readonly Collection[]) => [
  ...new Map(collections.map(collection => [collection.id, collection])).values(),
];

export const readItems = (collections: readonly Collection[]): CalendarItem[] =>
  mergeSame(
    distinct(collections).flatMap(collection => collection.flatMap(record => readItem(collection, record) ?? [])),
  ).sort(byTime);

const isOn = ({ day, lastDay }: CalendarItem, on: Day, long: Long) =>
  long === 'Only on the first day' ? day === on : day <= on && on <= lastDay;

export const listOn = (items: readonly CalendarItem[], on: Day, long: Long = 'On each day') =>
  items.filter(item => isOn(item, on, long));

// Where an item is in a week, as numbers of its days
interface Part {
  item: CalendarItem;
  from: number;
  to: number;
}

function splitUp(item: CalendarItem, week: readonly Day[], long: Long): Part[] {
  const days = week.flatMap((day, index) => (isOn(item, day, long) ? [index] : []));
  if (!days.length) return [];
  if (long === 'One bar across the days') return [{ item, from: days[0]!, to: days.at(-1)! }];
  return days.map(index => ({ item, from: index, to: index }));
}

// The lines below the numbers of a week. Each item is in the first line with room for it
export function fillLines(items: readonly CalendarItem[], week: readonly Day[], long: Long) {
  const lines: Part[][] = [];
  for (const part of items.flatMap(item => splitUp(item, week, long))) {
    const line = lines.find(parts => parts.every(({ from, to }) => to < part.from || part.to < from));
    if (line) line.push(part);
    else lines.push([part]);
  }
  return lines;
}

// When not all lines fit, the last one is left free to say how many more there are
export function fitLines(lines: readonly Part[][], count: number) {
  const left = lines.slice(count).flat();
  const isOverLeft = ({ from, to }: Part) => left.some(other => from <= other.to && other.from <= to);
  const hidden = [...left, ...(lines[count - 1] ?? []).filter(isOverLeft)];
  const shown = lines.slice(0, count).map(line => line.filter(part => !hidden.includes(part)));
  return { shown, hidden };
}

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

// When it starts, for where there is little room. What lasts several days is on each of them, so there it is the end
export function describeStart({ day, lastDay, start, isTask }: CalendarItem) {
  if (day !== lastDay) return `until ${describeShortDate(lastDay)}`;
  if (!start) return 'All day';
  // Nearly every task is due at 11:59 PM, so that is not worth showing
  const isEndOfDay = isTask && start.getHours() === 23 && start.getMinutes() === 59;
  return isEndOfDay ? '' : timeFormat.format(start);
}

// Such as "9:00 AM to 11:00 AM", or "April 5 to 9"
export function describeTime(item: CalendarItem) {
  if (item.day !== item.lastDay) return describeDays(item.day, item.lastDay);
  return [describeStart(item), item.end && timeFormat.format(item.end)].filter(Boolean).join(' to ');
}

export const describe = (item: CalendarItem) =>
  [item.isMissing && 'Missing', describeTime(item), item.collection.label].filter(Boolean).join(' · ');
