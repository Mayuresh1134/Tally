import type { HHMM, ISODate } from '../types';

const pad = (n: number) => String(n).padStart(2, '0');

export function toISODate(d: Date): ISODate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local midnight of the given date (never UTC, so the day cannot shift). */
export function parseISODate(s: ISODate): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function isISODate(s: unknown): s is ISODate {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return toISODate(parseISODate(s)) === s;
}

export function today(): ISODate {
  return toISODate(new Date());
}

export function addDays(s: ISODate, n: number): ISODate {
  const d = parseISODate(s);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

/** Whole days from a to b (b − a), unaffected by daylight-saving changes. */
export function daysBetween(a: ISODate, b: ISODate): number {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

export function startOfWeek(s: ISODate, weekStartsOn: 0 | 1): ISODate {
  const dow = parseISODate(s).getDay();
  const back = (dow - weekStartsOn + 7) % 7;
  return addDays(s, -back);
}

export function weekDays(weekStart: ISODate): ISODate[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
}

export function inRange(s: ISODate, from: ISODate, toInclusive: ISODate): boolean {
  return s >= from && s <= toInclusive;
}

/** Every day shown on a month page: whole weeks from the week holding the 1st to the week holding the last day. */
export function monthGrid(year: number, month0: number, weekStartsOn: 0 | 1): ISODate[] {
  const first = toISODate(new Date(year, month0, 1));
  const last = toISODate(new Date(year, month0 + 1, 0));
  const start = startOfWeek(first, weekStartsOn);
  const end = addDays(startOfWeek(last, weekStartsOn), 6);
  const days: ISODate[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) days.push(d);
  return days;
}

export function hhmmToMinutes(t: HHMM): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

export function minutesToHHMM(m: number): HHMM {
  const clamped = Math.max(0, Math.min(24 * 60 - 1, Math.round(m)));
  return `${pad(Math.floor(clamped / 60))}:${pad(clamped % 60)}`;
}

/** Minutes between two clock times; an end before the start is taken to be after midnight. */
export function durationBetween(start: HHMM, end: HHMM): number {
  const d = hhmmToMinutes(end) - hhmmToMinutes(start);
  return d >= 0 ? d : d + 24 * 60;
}

export function fmtMinutes(min: number): string {
  const m = Math.round(min);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h}h ${r}m` : `${h}h`;
}

export function fmtHours(min: number): string {
  const h = min / 60;
  return `${h % 1 === 0 ? h.toFixed(0) : h.toFixed(1)}h`;
}

const locale = 'en-GB';

export function fmtDate(s: ISODate, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }): string {
  return parseISODate(s).toLocaleDateString(locale, opts);
}

export function weekdayShort(s: ISODate): string {
  return fmtDate(s, { weekday: 'short' });
}

export function fmtWeekRange(weekStart: ISODate): string {
  const end = addDays(weekStart, 6);
  const a = parseISODate(weekStart);
  const b = parseISODate(end);
  if (a.getMonth() === b.getMonth()) return `${a.getDate()}–${b.getDate()} ${fmtDate(end, { month: 'long', year: 'numeric' })}`;
  if (a.getFullYear() === b.getFullYear())
    return `${fmtDate(weekStart)} – ${fmtDate(end)} ${b.getFullYear()}`;
  return `${fmtDate(weekStart, { day: 'numeric', month: 'short', year: 'numeric' })} – ${fmtDate(end, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

/** ISO 8601 week number, used for labels such as "Week 47". */
export function isoWeekNumber(s: ISODate): number {
  const d = parseISODate(s);
  const thursday = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const jan4 = new Date(thursday.getFullYear(), 0, 4);
  return 1 + Math.round(((thursday.getTime() - jan4.getTime()) / 86_400_000 - 3 + ((jan4.getDay() + 6) % 7)) / 7);
}

export function relativeDays(s: ISODate, from: ISODate = today()): string {
  const n = daysBetween(from, s);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  if (n > 0) return `in ${n} days`;
  return `${-n} days ago`;
}

export function timeAgo(ms: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}
