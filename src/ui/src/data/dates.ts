// Moments in the user's own time zone

// For an input with type="datetime-local", which has no time zone, such as 2027-01-12T09:00
export function toDateTimeInput(moment: string) {
  const date = new Date(moment);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export const fromDateTimeInput = (text: string) => new Date(text).toISOString();

export const formatDateTime = (moment: string) => toDateTimeInput(moment).replace('T', ' ');
