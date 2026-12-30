import type { FieldInfo } from '#protocol/browser.ts';

export const KINDS: Record<FieldInfo['kind'], string> = {
  text: 'Text',
  number: 'Number',
  boolean: 'Yes or no',
  date: 'Date',
  datetime: 'Date and time',
  select: 'Choice',
};
