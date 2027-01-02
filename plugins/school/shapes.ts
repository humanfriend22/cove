import { boolean, date, datetime, number, text } from '@cove/sdk/builders';

// Only the user fills it. Each From is the key of a course, such as "c_85ea8981:7", or empty
export const schoolClass = {
  name: text({ label: 'Name' }),
  icon: text({ label: 'Icon' }),
  disabled: boolean({ label: 'Disabled' }),
  assignmentsFrom: text({ label: 'Assignments from' }),
  gradesFrom: text({ label: 'Grades from' }),
  modulesFrom: text({ label: 'Modules from' }),
  calendarFrom: text({ label: 'Calendar from' }),
};

// The rest is once per source. A course, module or assignment in these is the id of that record in the same source

export const course = {
  name: text({ label: 'Name' }),
  score: number({ label: 'Score (%)' }),
  grade: text({ label: 'Grade' }),
  // Only School sets it, for the service that fills the source
  disabled: boolean({ label: 'Disabled' }),
};

export const assignment = {
  course: number({ label: 'Course' }),
  name: text({ label: 'Name' }),
  due: datetime({ label: 'Due' }),
  points: number({ label: 'Points' }),
  url: text({ label: 'Link' }),
  text: text({ label: 'Text' }),
  submittedAt: datetime({ label: 'Submitted' }),
  score: number({ label: 'Score' }),
  grade: text({ label: 'Grade' }),
  late: boolean({ label: 'Late' }),
  missing: boolean({ label: 'Missing' }),
  excused: boolean({ label: 'Excused' }),
  // Only the user sets it
  done: boolean({ label: 'Done' }),
};

export const module = {
  course: number({ label: 'Course' }),
  name: text({ label: 'Name' }),
  position: number({ label: 'Position' }),
  unlockAt: datetime({ label: 'Unlocks' }),
};

export const moduleItem = {
  module: number({ label: 'Module' }),
  assignment: number({ label: 'Assignment' }),
  title: text({ label: 'Title' }),
  type: text({ label: 'Type' }),
  position: number({ label: 'Position' }),
  indent: number({ label: 'Indent' }),
  url: text({ label: 'Link' }),
  text: text({ label: 'Text' }),
  addedAt: datetime({ label: 'Added' }),
};

export const event = {
  course: number({ label: 'Course' }),
  title: text({ label: 'Title' }),
  // Empty for an event that takes the whole day, which has a day instead
  start: datetime({ label: 'Start' }),
  end: datetime({ label: 'End' }),
  day: date({ label: 'Day' }),
  text: text({ label: 'Text' }),
  url: text({ label: 'Link' }),
};
