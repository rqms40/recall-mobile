import type { DayRange } from './dates.ts';

// Use UTC only to do Gregorian calendar arithmetic. These coordinates are
// never persisted as instants and do not move across device time zones.
const calendar = (day: string) => new Date(day + 'T12:00:00Z');
const iso = (d: Date) => d.toISOString().slice(0, 10);
export const monthStart = (day: string) => day.slice(0, 7) + '-01';
export function addDays(day: string, amount: number) {
  const d = calendar(day);
  d.setUTCDate(d.getUTCDate() + amount);
  return iso(d);
}
export function moveMonth(day: string, amount: number) {
  const first = calendar(monthStart(day));
  first.setUTCMonth(first.getUTCMonth() + amount);
  if (first.getUTCFullYear() < 1000 || first.getUTCFullYear() > 9999) return day;
  const last = new Date(first);
  last.setUTCMonth(first.getUTCMonth() + 1, 0);
  first.setUTCDate(Math.min(last.getUTCDate(), Number(day.slice(-2))));
  return iso(first);
}
export function monthEnd(day: string) {
  const d = calendar(monthStart(day));
  d.setUTCMonth(d.getUTCMonth() + 1, 0);
  return iso(d);
}
export const weekDay = (day: string) => (calendar(day).getUTCDay() + 6) % 7;
export const monday = (day: string) => addDays(day, -weekDay(day));
export function monthCells(day: string) {
  const start = monthStart(day),
    pad = weekDay(start);
  const count = Number(monthEnd(start).slice(-2));
  return Array.from({ length: Math.ceil((pad + count) / 7) * 7 }, (_, i) =>
    i < pad || i >= pad + count ? undefined : addDays(start, i - pad),
  );
}
export function selectDay(
  day: string,
  current?: DayRange,
  edge: 'start' | 'end' = 'start',
): DayRange {
  if (edge === 'end' && current)
    return day < current.start
      ? { start: day, end: current.start }
      : { start: current.start, end: day };
  return { start: day, end: day };
}
export function intersects(a: DayRange, b: DayRange) {
  return a.start <= b.end && a.end >= b.start;
}
