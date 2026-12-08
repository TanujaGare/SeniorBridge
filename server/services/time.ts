import { CAMPUS_UTC_OFFSET } from './knowledge.ts';

/** All slots are defined in campus time (IST, UTC+05:30, no DST); instants are stored in UTC ISO. */
const OFFSET_MS = 330 * 60_000;

export const campusDate = (d = new Date()) => new Date(d.getTime() + OFFSET_MS).toISOString().slice(0, 10);

export const toInstant = (date: string, time: string) => new Date(`${date}T${time}:00${CAMPUS_UTC_OFFSET}`);

export const weekdayOf = (date: string) => new Date(`${date}T12:00:00${CAMPUS_UTC_OFFSET}`).getUTCDay();

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const isValidDate = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  !Number.isNaN(new Date(`${s}T00:00:00Z`).getTime()) &&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
