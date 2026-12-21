import { intersects } from './calendar.ts';
import { localDay, type DayRange } from './dates.ts';
import type { Memory, Turn } from './memory.ts';
export type Axis = 'saved' | 'happened' | 'edited';
export const axes = {
  saved: 'Date saved',
  happened: 'Date happened',
  edited: 'Last edited',
} as const;
export function datesFor(m: Memory, axis: Axis): DayRange | undefined {
  if (m.sample) return;
  if (axis === 'happened') return m.event ?? undefined;
  const stamp = axis === 'saved' ? m.created : m.edited;
  if (!stamp) return;
  const day = stamp.day ?? localDay(stamp.at);
  return { start: day, end: day };
}
export function inRange(m: Memory, axis: Axis, range: DayRange) {
  const dates = datesFor(m, axis);
  return !!dates && intersects(dates, range);
}
export function discussionDay(t: Turn) {
  return t.local?.day ?? localDay(t.date);
}
export function discussionOf(turns: Turn[], id: string, at: number, range?: DayRange) {
  return turns.find((t) => {
    if (t.source !== id || t.question !== null || t.date > at) return false;
    const day = discussionDay(t);
    return !range || (day >= range.start && day <= range.end);
  });
}
