import { boolean, collection, date, datetime, list, number, select, text } from '@cove/sdk/builders';

// What is read of any record with a date. Only the title is needed, and a date or a day
export const event = {
  title: text({ label: 'Title', matches: ['name'] }),
  date: datetime({ label: 'Date', matches: ['due', 'start'] }),
  // In place of the date, for what takes the whole day
  day: date({ label: 'Day' }),
  end: datetime({ label: 'End' }),
  // Only the user sets it. With it, a record can be ticked
  done: boolean({ label: 'Done' }),
  // With any of these three the source says that it is done
  finished: datetime({ label: 'Finished', matches: ['submitted'] }),
  score: number({ label: 'Score' }),
  excused: boolean({ label: 'Excused' }),
  missing: boolean({ label: 'Missing' }),
  text: text({ label: 'Text' }),
  link: text({ label: 'Link', matches: ['url'] }),
};

// The settings that the page and its widgets share

export const showSetting = list(collection(event), { label: 'Show', itemLabel: 'collection' });

export const longSetting = select(['One bar across the days', 'On each day', 'Only on the first day'], {
  label: 'Events of several days',
  default: 'One bar across the days',
});

export type Long = NonNullable<typeof longSetting.default>;
