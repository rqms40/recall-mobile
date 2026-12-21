import { retracted } from './qualifiers.ts';
import { addDays, monday, monthEnd, monthStart, moveMonth, weekDay } from './calendar.ts';
import { absoluteDate, datePattern, dayNumber } from './datePatterns.ts';
import { validDay, validRange, type EventDate } from './dates.ts';
import { eventClause } from './metadata.ts';

export type Reading =
  | { kind: 'none' }
  | { kind: 'ambiguous' | 'reference'; phrase: string }
  | { kind: 'date'; event: EventDate & { phrase: string }; rest: string };

const counts: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  isang: 1,
  dalawang: 2,
  tatlong: 3,
};

function relativeDate(words: string, today: string): EventDate | undefined {
  words = words.replace(/^this past /u, 'last ');
  const day = (offset: number, part?: EventDate['part']): EventDate => {
    const start = addDays(today, offset);
    return { start, end: start, precision: 'day', basis: 'relative', ...(part ? { part } : {}) };
  };
  if (/^(?:kamakalawa|(?:the )?day before yesterday)$/u.test(words)) return day(-2);
  if (/^(?:noong|nung) isang araw$/u.test(words)) return { ...day(-2), approximate: true };
  const earlier = /^(\w+) (days?|weeks?|araw|linggo) (?:ago|(?:na ang )?nakalipas)$/u.exec(words);
  if (earlier) {
    const n = counts[earlier[1]!] ?? Number(earlier[1]);
    if (n > 0) return day(-n * (/week|linggo/u.test(earlier[2]!) ? 7 : 1));
  }
  if (/^(?:last night|(?:noong |nung )?kagabi)$/u.test(words)) return day(-1, 'night');
  if (
    /^(?:last|this|noong nakaraang|nung nakaraang|nakaraang|nakalipas na|noong nakalipas na|nung nakalipas na|ngayong|itong) (?:month|buwan|week|linggo|weekend)$/u.test(
      words,
    )
  ) {
    const past = !/^(this|ngayong|itong)/u.test(words);
    if (/month|buwan/u.test(words)) {
      const start = monthStart(moveMonth(today, past ? -1 : 0));
      return { start, end: monthEnd(start), basis: 'relative', precision: 'month' };
    }
    const weekend = words.endsWith('weekend');
    const start = addDays(monday(today), (past ? -7 : 0) + (weekend ? 5 : 0));
    return {
      start,
      end: addDays(start, weekend ? 1 : 6),
      basis: 'relative',
      precision: weekend ? 'weekend' : 'week',
    };
  }
  if (/^(?:last|noong|nung|nitong|nakaraang) /u.test(words)) {
    const target = dayNumber.get(words.split(' ').at(-1)!);
    if (target !== undefined) return day(-((weekDay(today) - target + 7) % 7 || 7));
  }
  if (
    /\b(?:yesterday|today|kahapon|kanina|kaninang|ngayong|itong|morning|afternoon|evening)\b/u.test(
      words,
    )
  ) {
    const part = /morning|umaga/u.test(words)
      ? 'morning'
      : /afternoon|hapon$/u.test(words.replace('kahapon', ''))
        ? 'afternoon'
        : /evening|gabi/u.test(words)
          ? 'evening'
          : /night/u.test(words)
            ? 'night'
            : /earlier|kanina/u.test(words)
              ? 'earlier'
              : undefined;
    return day(/yesterday|kahapon/u.test(words) ? -1 : 0, part);
  }
}

const reference =
  /\b(?:nung|noong) (?:pumunta|nagpunta|dumaan|bumisita) (?:ako|kami|tayo) (?:doon|dun|roon)\b/iu;
const approximate = /^(?:around|about|roughly|approximately|bandang|mga) /iu;
export function readDate(text: string, anchor?: string): Reading {
  // In a capitalized destination such as "Mon Ami", a weekday
  // abbreviation belongs to the name. Standalone weekdays remain vague.
  const matches = [...text.matchAll(datePattern)].filter((match) => {
    if (!/^(?:Mon|Tues?|Wed|Thurs?|Fri|Sat|Sun)$/u.test(match[0])) return true;
    const left = text.slice(0, match.index);
    const right = text.slice(match.index + match[0].length);
    return (
      !/\b(?:to|sa|at|in|visit(?:ed)?|from|near|by|inside|outside) $/iu.test(left) ||
      !/^ \p{Lu}[\p{L}\p{M}]+/u.test(right)
    );
  });
  if (!matches.length) {
    const phrase = reference.exec(text)?.[0];
    return phrase ? { kind: 'reference', phrase } : { kind: 'none' };
  }
  const found = matches[0]!;
  const phrase = found[0];
  const words = phrase.trim().toLowerCase().replace(/\s+/gu, ' ').replace(approximate, '');
  const event =
    absoluteDate(words, anchor) ?? (validDay(anchor) ? relativeDate(words, anchor) : undefined);
  if (!event || !validRange(event) || matches.length > 1)
    return {
      kind: 'ambiguous',
      phrase: matches.length > 1 ? matches.map((m) => m[0]).join(' / ') : phrase,
    };
  const rest = (text.slice(0, found.index) + ' ' + text.slice(found.index + phrase.length))
    .trim()
    .replace(/^,\s*/u, '')
    .replace(/\s+/gu, ' ')
    .replace(/\s+([.!?,])/gu, '$1')
    .replace(/,\s*([?!.])$/u, '$1');
  return {
    kind: 'date',
    event: { ...event, phrase, ...(approximate.test(phrase) ? { approximate: true } : {}) },
    rest,
  };
}

// No parser inference for older statements whose local day wasn't preserved.
// Restrict the evidence to the clause mentioning the time. A date from another
// sentence, a plan, a preference or a birthday cannot date a completed event.
export function interpretNote(text: string, anchor?: string): EventDate | undefined {
  if (!anchor || !validDay(anchor)) return;
  let date = readDate(text, anchor);
  if (date.kind === 'ambiguous') {
    // A preference or cancelled plan in another sentence cannot supply a
    // visit's date, and cannot mask it either. Never choose between two
    // completed actions that give different dates.
    const candidates = [];
    for (const part of text.match(/[^.!?;\n]+[.!?]?/gu) ?? []) {
      const clause = part.trim();
      if (!clause || retracted(text, clause)) continue;
      const candidate = readDate(clause, anchor);
      if (candidate.kind === 'date' && eventClause(candidate.rest))
        candidates.push({ clause, date: candidate });
      else if (candidate.kind === 'ambiguous' && eventClause(clause)) return;
    }
    const first = candidates[0];
    // An identical date repeated on two completed sentences is still a
    // single date. Do not erase the distinction between morning and evening.
    if (!first || !candidates.every((c) => c.date.event.phrase === first.date.event.phrase)) return;
    date = first.date;
    text = first.clause;
  }
  if (date.kind !== 'date' || date.event.start > anchor) return;
  const i = text.indexOf(date.event.phrase);
  const left = text
    .slice(0, i)
    .split(/[.!?;\n]/u)
    .at(-1)!;
  const right = text.slice(i + date.event.phrase.length).split(/(?<=[.!?;\n])/u)[0] ?? '';
  const clause = (left + ' ' + right).trim().replace(/^,\s*/u, '').replace(/\s+/gu, ' ');
  if (!eventClause(clause) || retracted(text, (left + date.event.phrase + right).trim())) return;
  return date.event;
}
