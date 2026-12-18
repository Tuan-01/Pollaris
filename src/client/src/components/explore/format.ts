const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

/** "1 vote", "12 votes", "15.2K votes" */
export const countLabel = (count: number, noun: string) =>
  `${compact.format(count)} ${noun}${count === 1 ? '' : 's'}`;

function duration(ms: number): string {
  const [value, unit] = ms >= DAY ? [ms / DAY, 'day'] : ms >= HOUR ? [ms / HOUR, 'hour'] : [ms / MINUTE, 'minute'];
  const whole = Math.max(1, Math.floor(value));
  return `${whole} ${unit}${whole === 1 ? '' : 's'}`;
}

export const timeAgo = (iso: string, now = Date.now()) => `${duration(now - Date.parse(iso))} ago`;

/** The server decides whether a poll is open; the browser clock is only used to word the remaining time. */
export function deadlineLabel(poll: { isOpen: boolean; deadline: string }, now = Date.now()): string {
  if (!poll.isOpen) return 'Voting ended';
  const left = Date.parse(poll.deadline) - now;
  return left < MINUTE ? 'Closing soon' : `${duration(left)} left`;
}

export const fullDate = (iso: string) => new Date(iso).toLocaleString();
