import { collection, list, text } from '@cove/sdk/builders';
import { defineService } from '@cove/sdk/server';
import { FROM, keyOf, KINDS } from './classes.ts';
import { assignment, course, event, module, moduleItem, schoolClass } from './shapes.ts';

export const school = defineService({
  id: 'school',
  label: 'School',
  settings: {
    classes: collection(schoolClass, { label: 'Classes' }),
    sources: list(
      {
        name: text({ label: 'Name' }),
        courses: collection(course, { label: 'Courses' }),
        assignments: collection(assignment, { label: 'Assignments', optional: true }),
        modules: collection(module, { label: 'Modules', optional: true }),
        items: collection(moduleItem, { label: 'Module items', optional: true }),
        events: collection(event, { label: 'Events', optional: true }),
      },
      { label: 'Sources', itemLabel: 'source' },
    ),
  },
  // The page reads the collections itself
  async start({ data }) {
    // A course is disabled when every class that uses it is. One without a class stays as it is
    async function updateCourses() {
      const isDisabled = new Map<string, boolean>();
      for (const schoolClass of await data.classes.query()) {
        for (const kind of KINDS) {
          const key = schoolClass[FROM[kind]];
          if (key) isDisabled.set(key, !!schoolClass.disabled && (isDisabled.get(key) ?? true));
        }
      }
      for (const { courses } of data.sources) {
        for (const course of await courses.query()) {
          const disabled = isDisabled.get(keyOf(courses, course));
          if (disabled !== undefined && disabled !== !!course.disabled) {
            await courses.save([{ id: course.id, disabled }]);
          }
        }
      }
    }
    data.classes.on('change', updateCourses);
    await updateCourses();
  },
});
