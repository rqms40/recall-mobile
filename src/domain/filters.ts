import { addDays, monday, monthEnd, monthStart } from './calendar.ts';
import { axes, datesFor, inRange, type Axis } from './chronology.ts';
import { formatDay, formatRange, type DayRange } from './dates.ts';
import { metadata } from './metadata.ts';
import { categoriesOf, type Category, type Memory } from './memory.ts';

export const views = ['All', 'Timeline', 'Calendar'] as const;
export type BrowseView = (typeof views)[number];
export const periods = ['Today', 'Yesterday', 'This week', 'Last week', 'This month'] as const;
export const order = {
  newest: 'Newest first',
  oldest: 'Oldest first',
  edited: 'Recently edited',
  relevance: 'Relevance',
} as const;
export type Facet = 'people' | 'places' | 'tags';
export type Query = {
  text?: string;
  axis?: Axis;
  range?: DayRange | 'unknown';
  categories?: Category[];
  people?: string[];
  places?: string[];
  tags?: string[];
  status?: 'personal' | 'sample';
  sort?: keyof typeof order;
  blocked?: true;
};
export function periodRange(period: (typeof periods)[number], today: string): DayRange {
  if (period === 'This month') return { start: monthStart(today), end: monthEnd(today) };
  if (period === 'This week' || period === 'Last week') {
    const start = addDays(monday(today), period === 'Last week' ? -7 : 0);
    return { start, end: addDays(start, 6) };
  }
  const day = addDays(today, period === 'Yesterday' ? -1 : 0);
  return { start: day, end: day };
}
const fold = (value: string) =>
  value.trim().normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '').replace(/\s+/gu, ' ');
const fields = ['people', 'places', 'tags'] as const;
export function optionsFor(memories: Memory[]) {
  const options = {
    people: new Map<string, string>(),
    places: new Map<string, string>(),
    tags: new Map<string, string>(),
  };
  for (const m of memories) {
    const spans = metadata(m);
    for (const field of fields)
      for (const value of spans[field]) {
        const key = fold(value.text);
        if (!options[field].has(key)) options[field].set(key, value.text);
      }
  }
  return {
    people: [...options.people.values()].sort(),
    places: [...options.places.values()].sort(),
    tags: [...options.tags.values()].sort(),
  };
}
function byDate(a: number | undefined, b: number | undefined, reverse = false) {
  if (a === b) return 0;
  if (a === undefined) return 1;
  if (b === undefined) return -1;
  return reverse ? a - b : b - a;
}
export function selectMemories(memories: Memory[], query: Query = {}): Memory[] {
  if (query.blocked) return [];
  const needle = fold(query.text ?? '');
  const words = needle ? needle.split(' ') : [];
  const selected = fields.flatMap((field) =>
    query[field]?.length ? [{ field, values: new Set(query[field].map(fold)) }] : [],
  );
  const axis = query.axis ?? 'saved';
  const sort = query.sort ?? 'newest';
  const result = [];
  for (const m of memories) {
    if (query.status && (m.sample ? 'sample' : 'personal') !== query.status) continue;
    if (query.categories?.length && !categoriesOf(m).some((c) => query.categories!.includes(c)))
      continue;
    if (
      query.range === 'unknown' ? datesFor(m, axis) : query.range && !inRange(m, axis, query.range)
    )
      continue;
    if (
      !selected.every(({ field, values }) =>
        metadata(m)[field].some((v) => values.has(fold(v.text))),
      )
    )
      continue;
    let score = 0;
    if (needle) {
      const text = fold(m.text);
      if (!words.every((word) => text.includes(word))) continue;
      score =
        (text === needle ? 4 : text.startsWith(needle) ? 3 : text.includes(needle) ? 2 : 1) +
        needle.length / Math.max(1, text.length);
    }
    const when =
      sort === 'edited' || (axis === 'edited' && sort !== 'relevance')
        ? m.edited?.at
        : axis === 'happened'
          ? m.event?.start
          : m.created?.at;
    result.push({
      m,
      score,
      when: typeof when === 'string' ? Number(when.replaceAll('-', '')) : when,
    });
  }
  return result
    .sort(
      (a, b) =>
        (sort === 'relevance' ? b.score - a.score : 0) ||
        byDate(a.when, b.when, sort === 'oldest') ||
        byDate(a.m.created?.at, b.m.created?.at) ||
        b.m.date - a.m.date,
    )
    .map((v) => v.m);
}

export function countDays(memories: Memory[], axis: Axis, month: string) {
  const start = monthStart(month),
    end = monthEnd(month);
  const counts = new Map<string, number>();
  for (const m of memories) {
    const dates = datesFor(m, axis);
    if (!dates || dates.end < start || dates.start > end) continue;
    const last = dates.end > end ? end : dates.end;
    let day = dates.start < start ? start : dates.start;
    while (day <= last) {
      counts.set(day, (counts.get(day) ?? 0) + 1);
      if (day === last) break;
      day = addDays(day, 1);
    }
  }
  return counts;
}

export function dayTitle(day: string, today: string) {
  const label = day === today ? 'Today' : day === addDays(today, -1) ? 'Yesterday' : '';
  return (label ? label + ' · ' : '') + formatDay(day, true);
}
export type Group = { key: string; title: string; data: Memory[]; day?: string };
export function sectionsFor(
  memories: Memory[],
  query: Query,
  view: BrowseView,
  today: string,
): Group[] {
  if (view === 'All')
    return [
      { key: 'personal', title: 'Your memories', data: memories.filter((m) => !m.sample) },
      { key: 'sample', title: 'Sample memories', data: memories.filter((m) => m.sample) },
    ].filter((group) => group.data.length);
  const groups = new Map<string, Group>();
  const start = query.range && query.range !== 'unknown' ? query.range.start : undefined;
  for (const m of memories) {
    const dates = datesFor(m, query.axis ?? 'saved');
    const day = dates && start && dates.start < start ? start : dates?.start;
    const key = day ?? 'unknown';
    let group = groups.get(key);
    if (!group) {
      group = { key, day, title: day ? dayTitle(day, today) : 'Unknown date', data: [] };
      groups.set(key, group);
    }
    group.data.push(m);
  }
  return [...groups.values()].sort((a, b) =>
    !a.day
      ? 1
      : !b.day
        ? -1
        : query.sort === 'oldest'
          ? a.day.localeCompare(b.day)
          : b.day.localeCompare(a.day),
  );
}
export type FilterChip = { key: keyof Query; label: string; item?: string };
export function activeFilters(q: Query) {
  const chips: FilterChip[] = [];
  if (q.blocked) return [{ key: 'blocked', label: 'Selection changed' } satisfies FilterChip];
  if (q.status)
    chips.push({ key: 'status', label: q.status === 'sample' ? 'Samples only' : 'Personal only' });
  if (q.text?.trim()) chips.push({ key: 'text', label: '“' + q.text.trim() + '”' });
  if (q.range)
    chips.push({
      key: 'range',
      label:
        axes[q.axis ?? 'saved'] +
        ' · ' +
        (q.range === 'unknown' ? 'Unknown' : formatRange(q.range)),
    });
  if (q.axis && q.axis !== 'saved') chips.push({ key: 'axis', label: axes[q.axis] });
  for (const key of ['categories', ...fields] as const)
    for (const item of q[key] ?? []) chips.push({ key, label: item, item });
  if (q.sort && q.sort !== 'newest') chips.push({ key: 'sort', label: order[q.sort] });
  return chips;
}
export function withoutFilter(q: Query, chip: FilterChip) {
  const next = { ...q };
  const key = chip.key;
  if (chip.item && (key === 'people' || key === 'tags' || key === 'places'))
    next[key] = q[key]?.filter((s) => s !== chip.item);
  else if (key === 'categories') next.categories = q.categories?.filter((c) => c !== chip.item);
  else delete next[key];
  return next;
}
export function scopeLabel(q: Query) {
  return (
    activeFilters(q)
      .filter((c) => c.key !== 'axis' || !q.range)
      .map((c) => c.label)
      .join(' · ') || 'All personal memories'
  );
}
