/** All times are shown in campus time (IST) so juniors and seniors see the same clock */
const TZ = 'Asia/Kolkata';

export const fmtDateTime = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', {
    timeZone: TZ,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(iso)) + ' IST';

export const fmtDate = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' }).format(
    new Date(iso.length === 10 ? `${iso}T12:00:00+05:30` : iso),
  );

export function timeAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const yearLabel = (y?: number | null) => (y ? ['', '1st', '2nd', '3rd', '4th', '5th'][y] + ' year' : '');
export const titleCase = (s: string) => s.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
export const COMM_LABEL: Record<string, string> = {
  'in-person': 'In person',
  'video-call': 'Video call',
  chat: 'Chat',
};
