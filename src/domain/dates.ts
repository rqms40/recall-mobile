// A civil day is not an instant. Never construct a local midnight to represent
// an event for which the speaker gave only a date.
export type LocalClock = { day: string; zone: string; offset: number };
export type Stamp = { at: number } & Partial<LocalClock>;
export type DayRange = { start: string; end: string };
export type EventDate = DayRange & {
  precision: 'day' | 'week' | 'weekend' | 'month' | 'range';
  basis: 'relative' | 'absolute' | 'manual';
  phrase?: string;
  /** Set for a later statement that supplies its own relative wording. */
  reference?: Stamp;
  approximate?: boolean;
  part?: 'morning' | 'night' | 'earlier' | 'afternoon' | 'evening';
};

const two = (n: number) => String(n).padStart(2, '0');
export function localDay(at: number) {
  const d = new Date(at);
  return [String(d.getFullYear()).padStart(4, '0'), two(d.getMonth() + 1), two(d.getDate())].join(
    '-',
  );
}

export function localClock(at: number): LocalClock {
  const offset = -new Date(at).getTimezoneOffset() || 0;
  let name: string | undefined;
  try {
    name = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    // Some older mobile builds expose an offset but not an IANA name.
  }
  const delta = Math.abs(offset);
  const fixed =
    'UTC' + (offset < 0 ? '-' : '+') + two(Math.floor(delta / 60)) + ':' + two(delta % 60);
  return { day: localDay(at), zone: name || fixed, offset };
}

export const stamp = (at: number) => ({ at, ...localClock(at) });
export function validDay(day: unknown): day is string {
  if (typeof day !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/u.test(day)) return false;
  const d = new Date(day + 'T00:00:00.000Z');
  return Number.isFinite(d.valueOf()) && d.toISOString().slice(0, 10) === day;
}
export function validRange(range: DayRange) {
  return validDay(range.start) && validDay(range.end) && range.start <= range.end;
}
export function manualDate(start: string, end: string = start): EventDate {
  if (!validRange({ start, end })) throw Error('Invalid event dates');
  return { start, end, precision: start === end ? 'day' : 'range', basis: 'manual' };
}

// Format the original wall clock even after travel or a change in daylight
// saving. For a migrated instant with no original zone use the current zone.
export function formatStamp(value: Stamp, locale = 'en-US') {
  const known = value.offset !== undefined;
  const date = new Date(value.at + (value.offset ?? 0) * 60000);
  return date.toLocaleString(locale, {
    ...(known ? { timeZone: 'UTC' } : {}),
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

// Reuse the formatter across calendar cells and long recaps. The formatter
// holds only locale options and never stores a user's dates or messages.
const formats = new Map<string, Intl.DateTimeFormat>();
export function formatDay(day: string, weekday = false, locale = 'en-US') {
  const key = locale + (weekday ? '/long' : '/short');
  let format = formats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, {
      timeZone: 'UTC',
      month: weekday ? 'long' : 'short',
      day: 'numeric',
      year: 'numeric',
      ...(weekday ? { weekday: 'long' } : {}),
    });
    formats.set(key, format);
  }
  return format.format(new Date(day + 'T12:00:00Z'));
}
export function formatRange(range: DayRange, weekday = false, locale = 'en-US') {
  const first = formatDay(range.start, weekday, locale);
  return range.start === range.end ? first : first + ' – ' + formatDay(range.end, weekday, locale);
}
