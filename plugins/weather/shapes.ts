import { date, number, text } from '@cove/sdk/builders';

export const day = {
  date: date({ label: 'Date' }),
  conditions: text({ label: 'Conditions' }),
  high: number({ label: 'High' }),
  low: number({ label: 'Low' }),
  rain: number({ label: 'Chance of rain (%)' }),
  // Only set on today
  now: number({ label: 'Temperature now' }),
};
