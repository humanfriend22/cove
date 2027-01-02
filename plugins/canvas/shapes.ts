import { boolean, date, datetime, number, text } from '@cove/sdk/builders';

// A course, module or assignment in these is Cove's id of that record

export const course = {
  name: text({ label: 'Name' }),
  score: number({ label: 'Score (%)' }),
  grade: text({ label: 'Grade' }),
  // Set by the user, or by School. The service must never save it
  disabled: boolean({ label: 'Disabled' }),
};

export const assignment = {
  course: number({ label: 'Course' }),
  name: text({ label: 'Name' }),
  due: datetime({ label: 'Due' }),
  points: number({ label: 'Points' }),
  url: text({ label: 'Link' }),
  isQuiz: boolean({ label: 'Quiz' }),
  submittedAt: datetime({ label: 'Submitted' }),
  score: number({ label: 'Score' }),
  grade: text({ label: 'Grade' }),
  late: boolean({ label: 'Late' }),
  missing: boolean({ label: 'Missing' }),
  excused: boolean({ label: 'Excused' }),
  text: text({ label: 'Text' }),
  // Only the user sets it, in School. The service must never save it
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
  // Empty for an item that is not an assignment
  assignment: number({ label: 'Assignment' }),
  title: text({ label: 'Title' }),
  type: text({ label: 'Type' }),
  position: number({ label: 'Position' }),
  indent: number({ label: 'Indent' }),
  url: text({ label: 'Link' }),
  // Where the service reads the text of a page or discussion
  apiUrl: text({ label: 'API address' }),
  // Empty for an item that has no requirement
  completed: boolean({ label: 'Completed' }),
  // Only of a page or discussion that is not an assignment, which has the text itself
  text: text({ label: 'Text' }),
  // Empty for an item that was there when the course was first saved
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
