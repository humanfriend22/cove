const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const startOfDay = (moment: number) => new Date(moment).setHours(0, 0, 0, 0);

// When something changed, as short as it can be
export function describeTime(moment: number, now = Date.now()) {
  const ago = now - moment;
  if (ago < MINUTE) return 'Just now';
  if (ago < HOUR) return `${Math.floor(ago / MINUTE)} min ago`;
  // Rounded, since a day can have 23 or 25 hours
  const days = Math.round((startOfDay(now) - startOfDay(moment)) / (24 * HOUR));
  if (days === 0) return `${Math.floor(ago / HOUR)} h ago`;
  if (days === 1) return 'Yesterday';
  const isThisYear = new Date(moment).getFullYear() === new Date(now).getFullYear();
  return new Date(moment).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    ...(!isThisYear && { year: 'numeric' }),
  });
}
