// The spelling is part of the evidence. Match the original text and convert
// just the captures, so punctuation, offsets and mixed-language word order stay intact.
import { monthEnd, weekDay } from './calendar.ts';
import { validRange, type EventDate } from './dates.ts';

const months = [
  'january jan enero ene',
  'february feb pebrero peb',
  'march mar marso',
  'april apr abril abr',
  'may mayo',
  'june jun hunyo hun',
  'july jul hulyo hul',
  'august aug agosto ago',
  'september sept sep setyembre septiembre set',
  'october oct oktubre okt',
  'november nov nobyembre nob',
  'december dec disyembre dis',
];
const weekdays = [
  'monday lunés lunes mon',
  'tuesday martes tue tues',
  'wednesday miyerkules mierkules wed',
  'thursday huwebes hwebes thu thurs',
  'friday biyernes byernes viernes fri',
  'saturday sabado sáturday sábádo sat',
  'sunday linggo sun',
];
function vocabulary(groups: string[]) {
  return new Map(groups.flatMap((s, index) => s.split(' ').map((word) => [word, index] as const)));
}
export const dayNumber = vocabulary(weekdays);
const monthNumber = vocabulary(months);
const month = '(?:' + [...monthNumber.keys()].sort((a, b) => b.length - a.length).join('|') + ')';
const weekday = '(?:' + [...dayNumber.keys()].sort((a, b) => b.length - a.length).join('|') + ')';
const day = '(?:[0-9]{1,2})(?:st|nd|rd|th)?';
const year = '[1-9][0-9]{3}';
const ymd = year + '[-/][0-9]{1,2}[-/][0-9]{1,2}';
const numeric = '[0-9]{1,2}/[0-9]{1,2}(?:/(?:' + year + '|[0-9]{2}))?';
const namedDay =
  '(?:' +
  month +
  '\\.?\\s+' +
  day +
  '|' +
  day +
  '\\s+(?:ng )?' +
  month +
  ')(?:,?\\s+' +
  year +
  ')?';
const absolute = '(?:' + [ymd, numeric, namedDay].join('|') + ')';
// Full calendar labels can repeat the weekday as well as a date. Keep
// those words in the same span, then independently validate the weekday.
const withWeekday =
  '(?:' + weekday + ',?\\s+' + absolute + '|' + absolute + '\\s*\\(' + weekday + '\\))';
const dayFirst = new RegExp('^(' + weekday + '),?\\s+(' + absolute + ')$', 'iu');
const dayLast = new RegExp('^(' + absolute + ')\\s*\\((' + weekday + ')\\)$', 'iu');
const join = '(?:\\s*[-–—]\\s*|\\s+(?:through|to|until|hanggang|and)\\s+)';
const span =
  '(?:(?:from|between|mula|mula sa)\\s+)?' +
  absolute +
  join +
  '(?:' +
  absolute +
  '|' +
  day +
  '(?:,?\\s+' +
  year +
  ')?)';
const monthYear = month + '\\s+' + year;
const optionalPrefix = '(?:(?:on|in|noong|nung|nitong|sa)\\s+)?';
const daysAgo =
  '(?:(?:one|two|three|four|five|six|seven|eight|nine|ten|[1-9][0-9]?) (?:days?|weeks?) ago|(?:isang|dalawang|tatlong|[1-9][0-9]?) (?:araw|linggo) (?:na ang )?nakalipas)';
const relative = [
  '(?:the )?day before yesterday',
  '(?:noong|nung) isang araw',
  'kamakalawa',
  daysAgo,
  'earlier today',
  'this (?:morning|afternoon|evening|weekend|week|month)',
  'last (?:night|weekend|week|month)',
  'this past (?:weekend|week|month)',
  '(?:noong |nung )?(?:nakaraang|nakalipas na) (?:linggo|buwan|weekend)',
  '(?:itong|ngayong) (?:araw|linggo|buwan|umaga|gabi|hapon|weekend)',
  'kaninang (?:umaga|hapon|gabi)',
  '(?:noong |nung )?(?:kahapon|kagabi|kanina)(?: (?:ng|sa) (?:umaga|hapon|gabi))?',
  '(?:yesterday|today)(?: (?:morning|afternoon|evening|night))?',
  '(?:last|noong|nung|nitong|noong nakaraang|nakaraang) ' + weekday,
].join('|');
const vague = [
  '(?:next|this|on) ' + weekday,
  '(?:the )?other day',
  '(?:the )?(?:day|week|month) before',
  '(?:last|this|next) (?:year|summer|winter|fall|spring)',
  'next (?:week|weekend|month)',
  'recently',
  'some time ago',
  'a few (?:days|weeks) ago',
  'tomorrow',
  'bukas',
  'kamakailan',
  'noong isang linggo',
  weekday,
].join('|');
export const datePattern = new RegExp(
  '\\b(?:(?:around|about|roughly|approximately|bandang|mga)\\s+)?(?:' +
    optionalPrefix +
    '(?:' +
    [span, withWeekday, ymd, numeric, monthYear, namedDay].join('|') +
    ')|' +
    relative +
    '|' +
    vague +
    ')(?![\\p{L}\\p{M}\\d_])',
  'giu',
);
export function skipDatePrefix(sentence: string) {
  const phrase = sentence.matchAll(datePattern).next().value;
  if (!phrase || phrase.index !== 0) return sentence;
  return sentence.slice(phrase[0].length).replace(/^,?\s*/u, '');
}
const rangeRegex = new RegExp(
  '^(?:(?:from|between|mula|mula sa)\\s+)?(' + absolute + ')(' + join + ')(.+)$',
  'iu',
);
const yearMonthRegex = new RegExp('^(' + month + ')\\s+(' + year + ')$', 'iu');
const beforeMonth = new RegExp(
  '^(' + day + ')\\s+(?:ng )?(' + month + ')(?:,?\\s+(' + year + '))?$',
  'iu',
);
const afterMonth = new RegExp(
  '^(' + month + ')\\.?\\s+(' + day + ')(?:,?\\s+(' + year + '))?$',
  'iu',
);

const two = (n: number) => String(n).padStart(2, '0');
const date = (y: string, m: number, d: number) => y + '-' + two(m) + '-' + two(d);
function endpoint(text: string, defaultYear?: string, defaultMonth?: number) {
  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/u.exec(text);
  if (iso) return date(iso[1]!, Number(iso[2]), Number(iso[3]));
  const numeric = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/u.exec(text);
  if (numeric) {
    const a = Number(numeric[1]),
      b = Number(numeric[2]);
    if (a <= 12 && b <= 12 && a !== b) return;
    return date(numeric[3]!, a > 12 ? b : a, a > 12 ? a : b);
  }
  const head = afterMonth.exec(text),
    tail = beforeMonth.exec(text);
  const short = /^(\d{1,2})(?:st|nd|rd|th)?(?:,? (\d{4}))?$/u.exec(text);
  const m = head?.[1] ?? tail?.[2];
  const month = m ? (monthNumber.get(m) ?? -1) + 1 : defaultMonth;
  const day = head?.[2] ?? tail?.[1] ?? short?.[1];
  const year = head?.[3] ?? tail?.[3] ?? short?.[2] ?? defaultYear;
  if (month && day && year) return date(year, month, parseInt(day, 10));
}

export function labeledDay(text: string) {
  const phrase = text.replace(/^(?:on|in|noong|nung|nitong|sa) /iu, '');
  const first = dayFirst.exec(phrase);
  if (first) return { date: first[2]!, weekday: first[1]! };
  const last = dayLast.exec(phrase);
  if (last) return { date: last[1]!, weekday: last[2]! };
}

export function absoluteDate(text: string, anchor?: string): EventDate | undefined {
  const phrase = text.replace(/^(?:on|in|noong|nung|nitong|sa) /iu, '');
  const label = labeledDay(phrase);
  if (label) {
    const event = absoluteDate(label.date, anchor);
    return event && dayNumber.get(label.weekday.toLowerCase()) === weekDay(event.start)
      ? event
      : undefined;
  }
  const entireMonth = yearMonthRegex.exec(phrase);
  if (entireMonth) {
    const start = date(entireMonth[2]!, monthNumber.get(entireMonth[1]!)! + 1, 1);
    return { start, end: monthEnd(start), basis: 'absolute', precision: 'month' };
  }
  const parts = rangeRegex.exec(phrase);
  if (parts?.[2]?.trim() === 'and' && !phrase.startsWith('between ')) return;
  const first = parts?.[1] ?? phrase;
  const year = parts?.[3]?.match(/\b[1-9]\d{3}$/u)?.[0] ?? anchor?.slice(0, 4);
  const start = endpoint(first, year);
  if (!start) return;
  const end = parts?.[3] ? endpoint(parts[3], start.slice(0, 4), Number(start.slice(5, 7))) : start;
  if (!end || !validRange({ start, end })) return;
  // A future-sounding month/day without a year might mean last year.
  if (anchor && start > anchor && !/\b\d{4}\b/u.test(phrase)) return;
  return { start, end, basis: 'absolute', precision: parts ? 'range' : 'day' };
}
