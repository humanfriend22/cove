import { collection, secret, text, type RecordOf } from '@cove/sdk/builders';
import { defineService } from '@cove/sdk/server';
import {
  Canvas,
  RateLimitError,
  type CanvasAssignment,
  type CanvasContent,
  type CanvasCourse,
  type CanvasEvent,
  type CanvasModule,
  type CanvasModuleItem,
} from './canvas.ts';
import { assignment, course, event, module, moduleItem } from './shapes.ts';

interface Synced {
  id: number;
  externalId: string | null;
}

type Course = Synced & RecordOf<typeof course>;
type Item = Synced & RecordOf<typeof moduleItem>;

interface Collection<R> {
  query(options?: { after: number }): Promise<R[]>;
  delete(ids: number[]): Promise<void>;
}

// An assignment has its text already
const READABLE_TYPES = ['Page', 'Discussion'];

// What is locked has an explanation instead of a text
const textOf = ({ body, message, description, lock_explanation }: CanvasContent) =>
  body ?? message ?? description ?? lock_explanation ?? null;

function toCourse({ id, name, enrollments }: CanvasCourse) {
  const enrollment = enrollments?.find(({ type }) => type === 'student');
  return {
    externalId: String(id),
    name: name!,
    score: enrollment?.computed_current_score ?? null,
    grade: enrollment?.computed_current_grade ?? null,
  };
}

function toAssignment(found: CanvasAssignment, courseId: number) {
  const { submission } = found;
  return {
    externalId: String(found.id),
    course: courseId,
    name: found.name,
    due: found.due_at,
    points: found.points_possible,
    url: found.html_url,
    isQuiz: found.quiz_id !== undefined || found.is_quiz_lti_assignment === true,
    submittedAt: submission?.submitted_at ?? null,
    score: submission?.score ?? null,
    grade: submission?.grade ?? null,
    late: submission?.late ?? null,
    missing: submission?.missing ?? null,
    excused: submission?.excused ?? null,
    text: textOf(found),
  };
}

const toModule = ({ id, name, position, unlock_at }: CanvasModule, courseId: number) => ({
  externalId: String(id),
  course: courseId,
  name,
  position,
  unlockAt: unlock_at,
});

function toModuleItem(item: CanvasModuleItem, moduleId: number, assignmentId: number | undefined) {
  const type = item.quiz_lti ? 'Quiz' : item.type;
  return {
    externalId: String(item.id),
    module: moduleId,
    assignment: assignmentId ?? null,
    title: item.title,
    type,
    position: item.position,
    indent: item.indent,
    // For an external address, html_url is one of the API, which needs the token
    url: (type === 'ExternalUrl' ? item.external_url : item.html_url) ?? null,
    apiUrl: (READABLE_TYPES.includes(type) && item.url) || null,
    completed: item.completion_requirement?.completed ?? null,
  };
}

const toEvent = (found: CanvasEvent, courseId: number) => ({
  externalId: String(found.id),
  course: courseId,
  title: found.title,
  start: found.all_day ? null : found.start_at,
  end: found.all_day ? null : found.end_at,
  day: found.all_day ? found.all_day_date : null,
  text: found.description,
  url: found.html_url,
});

// An item has the id of its quiz or discussion, and not that of the assignment it belongs to
function indexAssignments(found: CanvasAssignment[], saved: { id: number }[]) {
  const ids = new Map<string, number>();
  for (const [index, { id, quiz_id, discussion_topic }] of found.entries()) {
    const savedId = saved[index]!.id;
    ids.set(`Assignment ${id}`, savedId);
    if (quiz_id !== undefined) ids.set(`Quiz ${quiz_id}`, savedId);
    if (discussion_topic) ids.set(`Discussion ${discussion_topic.id}`, savedId);
  }
  return ids;
}

async function readAll<R extends Synced>(collection: Collection<R>) {
  const all: R[] = [];
  let batch = await collection.query();
  while (batch.length) {
    all.push(...batch);
    batch = await collection.query({ after: batch.at(-1)!.id });
  }
  return all;
}

async function readCourse<R extends Synced & { course: number | null }>(collection: Collection<R>, course: number) {
  return (await readAll(collection)).filter(record => record.course === course);
}

// Deletes what Canvas no longer has, but not what the user added
async function deleteMissing<R extends Synced>(collection: Collection<R>, before: R[], saved: Synced[]) {
  const found = new Set(saved.map(({ id }) => id));
  const missing = before.filter(({ id, externalId }) => externalId !== null && !found.has(id));
  if (missing.length) await collection.delete(missing.map(({ id }) => id));
}

export const account = defineService({
  id: 'account',
  label: 'Canvas account',
  settings: {
    address: text({ label: 'Address, such as school.instructure.com' }),
    token: secret({ label: 'Access token' }),
    courses: collection(course, { label: 'Save courses to' }),
    assignments: collection(assignment, { label: 'Save assignments to' }),
    modules: collection(module, { label: 'Save modules to' }),
    items: collection(moduleItem, { label: 'Save module items to' }),
    // Optional, since an account saved before there were events has no collection for them
    events: collection(event, { label: 'Save events to', optional: true }),
  },

  start({ settings, data, every, warn }) {
    const canvas = new Canvas(settings.address!, settings.token!);
    const disabledCourses = new Set<number>();
    // Why a course could not be read, by its name
    const problems = new Map<string, string>();

    async function syncAssignments({ id, externalId }: Course) {
      const found = await canvas.listAssignments(externalId!);
      const saved = await data.assignments.save(found.map(assignment => toAssignment(assignment, id)));
      await deleteMissing(data.assignments, await readCourse(data.assignments, id), saved);
      return indexAssignments(found, saved);
    }

    async function saveTexts(items: Item[]) {
      for (const { id, assignment, apiUrl } of items) {
        if (assignment !== null || apiUrl === null) continue;
        let content: CanvasContent;
        try {
          content = await canvas.read(apiUrl);
        } catch (error) {
          if (error instanceof RateLimitError) throw error;
          // It keeps its old text, and the others can still be read
          continue;
        }
        await data.items.save([{ id, text: textOf(content) }]);
      }
    }

    async function readModules(course: number) {
      const modules = await readCourse(data.modules, course);
      const ids = new Set(modules.map(({ id }) => id));
      const items = (await readAll(data.items)).filter(({ module }) => ids.has(module!));
      return { modules, items };
    }

    async function syncModules({ id, externalId }: Course, assignmentIds: Map<string, number>) {
      const found = await canvas.listModules(externalId!);
      const { modules: before, items: itemsBefore } = await readModules(id);

      const saved = await data.modules.save(found.map(module => toModule(module, id)));
      const savedItems = await data.items.save(
        found.flatMap(({ items }, index) =>
          items.map(item => toModuleItem(item, saved[index]!.id, assignmentIds.get(`${item.type} ${item.content_id}`))),
        ),
      );

      await deleteMissing(data.items, itemsBefore, savedItems);
      await deleteMissing(data.modules, before, saved);

      if (itemsBefore.length) {
        const idsBefore = new Set(itemsBefore.map(item => item.id));
        // One that the user deleted is not in itemsBefore either, but got its time in an earlier sync
        const added = savedItems.filter(item => !idsBefore.has(item.id) && item.addedAt === null);
        const addedAt = new Date().toISOString();
        await data.items.save(added.map(item => ({ id: item.id, addedAt })));
      }
      await saveTexts(savedItems);
    }

    async function syncEvents({ id, externalId }: Course) {
      if (!data.events) return;
      const found = await canvas.listEvents(externalId!);
      const saved = await data.events.save(found.map(event => toEvent(event, id)));
      await deleteMissing(data.events, await readCourse(data.events, id), saved);
    }

    async function syncContents(course: Course) {
      await syncModules(course, await syncAssignments(course));
    }

    async function syncCourse(course: Course) {
      const messages = new Set<string>();
      for (const syncPart of [syncEvents, syncContents]) {
        try {
          await syncPart(course);
        } catch (error) {
          // The next request would only make it worse
          if (error instanceof RateLimitError) throw error;
          messages.add((error as Error).message);
        }
      }
      if (messages.size) problems.set(course.name!, [...messages].join(', '));
    }

    // Cove brings them back, with what the user changed, when a sync saves them again
    async function clearCourse({ id }: Course) {
      const { modules, items } = await readModules(id);
      // First, since they are found by their modules
      await deleteMissing(data.items, items, []);
      await deleteMissing(data.modules, modules, []);
      await deleteMissing(data.assignments, await readCourse(data.assignments, id), []);
      if (data.events) await deleteMissing(data.events, await readCourse(data.events, id), []);
    }

    async function updateCourse(course: Course) {
      problems.delete(course.name!);
      if (!disabledCourses.has(course.id)) await syncCourse(course);
      // Also when it was disabled during the sync
      if (disabledCourses.has(course.id)) {
        await clearCourse(course);
        problems.delete(course.name!);
      }
      const [first] = problems;
      warn(first ? `${first[0]} was not updated` : null, {
        details: [...problems].map(([name, message]) => `${name}: ${message}`).join('\n'),
      });
    }

    async function sync() {
      const courses = await data.courses.save((await canvas.listCourses()).map(toCourse));
      await deleteMissing(data.courses, await readAll(data.courses), courses);
      problems.clear();
      disabledCourses.clear();
      for (const { id, disabled } of courses) if (disabled) disabledCourses.add(id);
      for (const course of courses) await updateCourse(course);
    }
    every({ minutes: 15 }, sync);

    data.courses.on('change', async courses => {
      for (const course of courses) {
        const { id, externalId, disabled, deleted } = course;
        // Something else of it was changed
        if (!!disabled === disabledCourses.has(id)) continue;
        if (disabled) disabledCourses.add(id);
        else disabledCourses.delete(id);
        if (!deleted && externalId) await updateCourse(course);
      }
    });
  },
});
