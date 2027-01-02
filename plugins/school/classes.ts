import type { RecordOf, ServiceSettingOf, Shape } from '@cove/sdk/builders';
import type { Props } from '@cove/sdk/client';
import type { school } from './school.ts';
import { assignment, event, module, moduleItem } from './shapes.ts';

export type School = Props<{ settings: { school: ServiceSettingOf<typeof school, false> } }>['school'];
export type Source = School['data']['sources'][number];
export type Course = Source['courses'][number];
export type SchoolClass = School['data']['classes'][number];
export type ClassValues = Partial<Omit<SchoolClass, 'id'>>;
export type Kind = 'assignments' | 'grades' | 'modules' | 'calendar';

// The field of a class that says where each kind comes from
export const FROM = {
  assignments: 'assignmentsFrom',
  grades: 'gradesFrom',
  modules: 'modulesFrom',
  calendar: 'calendarFrom',
} as const;
export const KINDS = Object.keys(FROM) as Kind[];
export const KIND_LABELS: Record<Kind, string> = {
  assignments: 'Assignments',
  grades: 'Grades',
  modules: 'Modules',
  calendar: 'Calendar',
};

// A record of any collection, since ids are only unique within one: "c_85ea8981:7"
export const keyOf = (records: { id: string }, record: { id: number }) => `${records.id}:${record.id}`;

export function distinct<T>(items: readonly T[], readKey: (item: T) => string) {
  const first = new Map<string, T>();
  for (const item of items) if (!first.has(readKey(item))) first.set(readKey(item), item);
  return [...first.values()];
}

export const byName = (a: { name: string | null }, b: { name: string | null }) =>
  (a.name ?? '').localeCompare(b.name ?? '');

// Of two sources with the same courses only the first counts, or a key could mean either.
// While the service is not set up, settings can be missing, though their types say otherwise
export const readSources = ({ data }: School): Source[] =>
  distinct(
    (data.sources ?? []).filter(({ courses }) => courses),
    ({ courses }) => courses.id,
  );

export interface CourseOption {
  key: string;
  source: Source;
  course: Course;
}

const hasKind = ({ courses, assignments, modules, items, events }: Source, kind: Kind) =>
  ({
    assignments: !!assignments,
    grades: courses.fields.includes('score') || courses.fields.includes('grade'),
    modules: !!modules && !!items,
    calendar: !!events,
  })[kind];

const toOptions = (source: Source): CourseOption[] =>
  [...source.courses].sort(byName).map(course => ({ key: keyOf(source.courses, course), source, course }));

export const listCourses = (sources: readonly Source[]) =>
  sources.filter(source => KINDS.some(kind => hasKind(source, kind))).flatMap(toOptions);

export const listOptions = (sources: readonly Source[], kind: Kind) =>
  sources.filter(source => hasKind(source, kind)).flatMap(toOptions);

// Undefined when the key leads nowhere, such as to a course that was deleted
export const findOption = (sources: readonly Source[], key: string | null | undefined) =>
  key ? sources.flatMap(toOptions).find(option => option.key === key) : undefined;

// A new class, with this course for each kind that its source has
export const startFrom = ({ key, source, course }: CourseOption): ClassValues => ({
  name: course.name ?? null,
  ...Object.fromEntries(KINDS.filter(kind => hasKind(source, kind)).map(kind => [FROM[kind], key])),
});

export type Assignment = RecordOf<typeof assignment>;
export type ModuleRecord = RecordOf<typeof module>;

// What every list has, and what opens on the right
interface Listed {
  // Unlike the id of its record, the only one
  key: string;
  title: string | null;
  schoolClass: SchoolClass;
  // For "Open in Canvas"
  sourceName: string;
}

export interface Task extends Listed {
  kind: 'task';
  record: Assignment;
  // False when the source has no field for it
  canBeTicked: boolean;
}

export interface Item extends Listed {
  kind: 'item';
  record: RecordOf<typeof moduleItem>;
  module: ModuleRecord;
  task: Task | undefined;
}

export interface ClassEvent extends Listed {
  kind: 'event';
  record: RecordOf<typeof event>;
  date: string;
  // The last moment of it
  until: string;
  isAllDay: boolean;
}

export type Entry = Task | Item | ClassEvent;

// An unmatched field is undefined, though its type says null. Assigning still saves
function fillIn<S extends Shape>(shape: S, record: RecordOf<S>) {
  const filled = { id: record.id };
  for (const name of Object.keys(shape) as (keyof S)[]) {
    Object.defineProperty(filled, name, {
      enumerable: true,
      get: () => record[name] ?? null,
      set(value: never) {
        record[name] = value;
      },
    });
  }
  return filled as RecordOf<S>;
}

const toTask = (
  record: Assignment,
  assignments: NonNullable<Source['assignments']>,
  sourceName: string,
  schoolClass: SchoolClass,
): Task => ({
  kind: 'task',
  key: keyOf(assignments, record),
  title: record.name ?? null,
  record: fillIn(assignment, record),
  schoolClass,
  sourceName,
  canBeTicked: assignments.fields.includes('done'),
});

function listTasks({ source, course }: CourseOption, schoolClass: SchoolClass): Task[] {
  const { assignments } = source;
  if (!assignments) return [];
  return assignments
    .filter(record => record.course === course.id)
    .map(record => toTask(record, assignments, source.name, schoolClass));
}

// The assignments of the courses in assignmentsFrom. Those of a course that two classes use are there once
export const readTasks = (classes: readonly SchoolClass[], sources: readonly Source[]) =>
  distinct(
    classes.flatMap(schoolClass => {
      const option = findOption(sources, schoolClass.assignmentsFrom);
      return option ? listTasks(option, schoolClass) : [];
    }),
    ({ key }) => key,
  );

export interface Module {
  record: ModuleRecord;
  items: Item[];
}

type Placed = { id: number; position: number | null };
const byPosition = (a: Placed, b: Placed) => (a.position ?? 0) - (b.position ?? 0) || a.id - b.id;

export function readModules(schoolClass: SchoolClass, sources: readonly Source[]): Module[] {
  const option = findOption(sources, schoolClass.modulesFrom);
  if (!option) return [];
  const { modules, items, assignments, name: sourceName } = option.source;
  if (!modules || !items) return [];

  const findTask = (id: number | null) => {
    const found = id === null ? undefined : assignments?.find(record => record.id === id);
    return found && toTask(found, assignments!, sourceName, schoolClass);
  };
  return modules
    .filter(({ course }) => course === option.course.id)
    .map(record => fillIn(module, record))
    .sort(byPosition)
    .map(module => ({
      record: module,
      items: items
        .filter(record => record.module === module.id)
        .map(record => fillIn(moduleItem, record))
        .sort(byPosition)
        .map(record => ({
          kind: 'item',
          key: keyOf(items, record),
          title: record.title,
          schoolClass,
          sourceName,
          record,
          module,
          task: findTask(record.assignment),
        })),
    }));
}

// A heading between the items of a module, which has nothing to open
export const isHeading = ({ record }: Item) => record.type === 'SubHeader';

// The types are those of Canvas
const TYPE_LABELS: Record<string, string> = { ExternalUrl: 'Link', ExternalTool: 'Tool' };
export const describeType = ({ record: { type } }: Item) => TYPE_LABELS[type ?? ''] ?? type;

const isMidnight = (moment: string) => new Date(moment).getHours() === 0 && new Date(moment).getMinutes() === 0;

// The events of the course in calendarFrom, the first one first
export function readEvents(schoolClass: SchoolClass, sources: readonly Source[]): ClassEvent[] {
  const option = findOption(sources, schoolClass.calendarFrom);
  const events = option?.source.events;
  if (!option || !events) return [];
  return events
    .filter(({ course }) => course === option.course.id)
    .map(record => fillIn(event, record))
    .flatMap((record): ClassEvent[] => {
      // Without a time, a day would be read as UTC and could be the one before
      const date = record.start ?? (record.day && `${record.day}T00:00`);
      if (!date) return [];
      const end = record.end !== null && Date.parse(record.end) > Date.parse(date) ? record.end : null;
      return [
        {
          kind: 'event',
          key: keyOf(events, record),
          title: record.title,
          schoolClass,
          sourceName: option.source.name,
          record,
          date,
          // An end at midnight is the end of the day before
          until: end ? new Date(Date.parse(end) - 1).toISOString() : date,
          // From midnight to midnight is how Canvas saves several whole days
          isAllDay: record.start === null || (end !== null && isMidnight(date) && isMidnight(end)),
        },
      ];
    })
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
}

export interface Grades {
  score: number | null;
  grade: string | null;
  scores: Task[];
}

// The course in gradesFrom, and those of its assignments that have a score or grade
export function readGrades(schoolClass: SchoolClass, sources: readonly Source[]): Grades | undefined {
  const option = findOption(sources, schoolClass.gradesFrom);
  if (!option) return;
  return {
    score: option.course.score ?? null,
    grade: option.course.grade ?? null,
    scores: listTasks(option, schoolClass).filter(({ record }) => record.score !== null || record.grade !== null),
  };
}

// Canvas gives scores such as 23.333333
const numberFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
export const formatNumber = (value: number) => numberFormat.format(value);

// Such as "24/25", or what the teacher gave instead of a score
export function describeScore({ score, points, grade }: Assignment) {
  if (score === null) return grade;
  return points ? `${formatNumber(score)}/${formatNumber(points)}` : formatNumber(score);
}

// Such as "92.8% A-"
export const describeGrade = (grades: Grades | undefined) =>
  [grades?.score != null && `${formatNumber(grades.score)}%`, grades?.grade].filter(Boolean).join(' ');
