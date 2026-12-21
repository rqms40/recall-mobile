import { retracted } from '../domain/qualifiers.ts';
import { datesFor } from '../domain/chronology.ts';
import { formatDay, formatRange, type EventDate } from '../domain/dates.ts';
import { identity, relationQuery } from '../domain/facts.ts';
import { usesFilipino } from '../domain/intent.ts';
import type { Memory } from '../domain/memory.ts';
import { eventClause, metadata } from '../domain/metadata.ts';
import { readDate, type Reading } from '../domain/temporal.ts';
import { visitedPerson, visits } from '../domain/visits.ts';
import { tokens } from '../search/tokens.ts';
import type { Claim, Response } from './answers.ts';
import { eventBody, eventSentence } from './sentences.ts';
import { definite, instruction, statements } from './support.ts';
import { dateLabel, samePart } from './temporal.ts';

type Axis = 'saved' | 'happened' | 'places' | 'combined';
type Request = {
  axis: Axis;
  range: EventDate;
  anchor: string;
  tl: boolean;
  shared: boolean;
  topic?: string[];
};
export type Recap = (Pick<Request, 'axis' | 'range'> | { axis: 'selection' }) & {
  title: string;
  heading: string;
  period: string;
  followUp?: string;
};

const summary =
  /\b(?:recap|roundup|summari[sz]e|summary|highlights|buod|ibuod|i-?summari[sz]e)\b/iu;
const events =
  /^(?:what (?:did i do|have i done|happened|did we do(?: together)?|i did)|(?:my |our )?(?:events|activities)|(?:(?:an[ou][ -])?ano(?:ng| ang)? )?(?:mga )?(?:nangyari|ginawa (?:ko|namin|natin)))$/iu;
const saved =
  /^(?:(?:what (?:did i |have i |i )?)(?:save[ds]?|remember(?:ed)?|record(?:ed)?|write|wrote|note[ds]?|log(?:ged)?)|(?:my |all )?(?:saved )?(?:notes|memories)|(?:ano(?:ng| ang) )?(?:mga )?(?:itinala|sinulat|nai?-?save|tinandaan|naalala|naitala) ko)$/iu;
const places =
  /^(?:where did we go(?: together)?|saan (?:kami|tayo) pumunta|where (?:have (?:i|we) been|i['’]ve been|did i travel)|(?:which|what) places (?:did i visit|have i visited)|(?:my )?(?:places|destinations)(?: i visited)?|saan(?:-saan)? (?:ako (?:nakapunta|nagpunta)|(?:ako )?napunta|(?:ang )?mga napuntahan ko))$/iu;

// Only a period overview or a request for saved quotations can be a recap.
// Factual questions about a person or place still require evidence matching.
export function recapRequest(
  input: string,
  anchor: string,
  when: Reading = readDate(input, anchor),
): Request | undefined {
  const explicit = summary.test(input);
  if (
    when.kind === 'none' &&
    /^what (?:happened|did (?:i|we) do|have i done) over the weekend[?!.]*$/iu.test(input)
  ) {
    when = readDate(input.replace(/over the weekend/iu, 'last weekend'), anchor);
  }
  if (explicit && when.kind !== 'date') {
    // "Linggo" alone could be Sunday. The possessive phrase names a week.
    const implicit = input
      .replace(/\b(?:linggo ko|aking linggo|my week|weekly)\b/iu, 'this week')
      .replace(/\b(?:araw ko|aking araw|my day|daily)\b/iu, 'today')
      .replace(/\b(?:buwan ko|aking buwan|my month|monthly)\b/iu, 'this month');
    if (implicit !== input) when = readDate(implicit, anchor);
  }
  if (when.kind !== 'date') return;
  let body = when.rest
    .replace(/[.!?,]+$/u, '')
    .trim()
    .replace(/^(?:(?:can|could|would) you |please |give me |show me |list |tell me )+/iu, '')
    .replace(/\s+(?:over|during|on) (?:the )?(?:weekend|week|period) of$/iu, '')
    .replace(/\s+(?:during|for|on|in|please|noong|nung|sa)$/iu, '');
  if (explicit)
    body = body
      .replace(summary, ' ')
      .replace(/\s+/gu, ' ')
      .trim()
      .replace(
        /^(?:(?:of|for|ng|ang|mo|my|me|a|the|sa|yung|about|daily|weekly|monthly)(?: |$))+/iu,
        '',
      )
      .replace(/^(?:day|week|month)$/iu, '');
  const about = /^(.+?) (?:about|tungkol(?: sa| kay)?)(?: (.*))?$/iu.exec(body);
  let topic: string[] | undefined;
  if (about && saved.test(about[1]!)) {
    // Relationships must follow the identity and same-name checks in resolve.
    if (about[2] && relationQuery(about[2])) return;
    body = about[1]!;
    // An incomplete topic must not widen the request to the whole period.
    topic = tokens(about[2] ?? '');
  }
  const axis = events.test(body)
    ? 'happened'
    : saved.test(body)
      ? 'saved'
      : places.test(body)
        ? 'places'
        : explicit && !body
          ? 'combined'
          : undefined;
  if (!axis) return;
  return {
    axis,
    range: when.event,
    anchor,
    tl: usesFilipino(input),
    shared: /\b(?:we|namin|natin|kami|tayo)\b/iu.test(body),
    topic,
  };
}

type Entry = { day: string; key: string; text: string; kind: Claim['kind']; note: Memory };

// A place must be attached to the completed activity in this very sentence.
// Object storage, a person after "with", or a place on a separate line do
// not identify a location for the user.
export function placeIn(sentence: string) {
  const visit = visits(sentence)[0];
  if (visit) {
    if (
      visitedPerson(visit.place) ||
      /^(?:my|her|his|your|their|our|si|sina|aking|kanyang|me|us|them|him|you)\b/iu.test(
        visit.place,
      )
    )
      return;
    return visit.place;
  }
  const event = eventClause(sentence);
  if (
    !event?.action ||
    !/^(?:met|was (?:at|in)|were (?:at|in)|stayed|ate|worked|arrived|played|shopped|shopping|kumain|nagtrabaho|namili|nag-?shopping|nakipagkita)$/iu.test(
      event.action,
    )
  )
    return;
  const match = /\b(?:at|in|sa) (?:the )?([^.,!?;#]+)/iu.exec(event.words);
  const place = match?.[1]
    ?.split(/\s+(?:with|and|for|by|near|from|kasama|before|after|then|until|at|para|on)\b/iu)[0]
    ?.trim();
  if (
    !place ||
    place.length > 90 ||
    /^(?:this|that|my|their|her|his|your|our|ang|aking|mga|home with|\d+(?::\d+)?)\b/iu.test(place)
  )
    return;
  return place;
}

function normalizedVisit(text: string) {
  return identity(text).replace(
    /^(i|we) (?:visited|went to|traveled to|travelled to) /u,
    '$1 visited ',
  );
}

function savedInPeriod(note: Memory, range: EventDate) {
  const day = datesFor(note, 'saved')?.start;
  if (!day || day < range.start || day > range.end) return;
  if (range.part && range.part !== 'earlier') {
    const stamp = note.created!;
    if (stamp.offset === undefined) return;
    const hour = new Date(stamp.at + stamp.offset * 60000).getUTCHours();
    const part = hour < 5 ? 'night' : hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
    if (!samePart(range.part, part)) return;
  }
  return day;
}

// An explicitly confirmed addition is part of the original event. Mere
// proximity to a name in a different sentence is not participation.
export function participated(note: Memory, body: string, people?: string[]) {
  const direct = metadata(body === note.text ? note : { ...note, text: body }).companions;
  const confirmed = note.confirmedFrom;
  const linked =
    confirmed === undefined ? [] : metadata(note).companions.filter((p) => p.start >= confirmed);
  const names = [...direct, ...linked];
  if (!people?.length) return names.length > 0 || /\b(?:we|kami|tayo|namin|natin)\b/iu.test(body);
  return names.some(({ text }) =>
    people.some(
      (value) => identity(value) === identity(text.replace(/^(?:my |our |aking )| ko$/giu, '')),
    ),
  );
}

function entries(request: Request, note: Memory, now: number): Entry[] {
  if (note.sample || (note.created?.at ?? note.date) > now) return [];
  const { axis, range, anchor, shared } = request;
  const { event } = note;
  const rows: Entry[] = [];
  if (
    axis !== 'saved' &&
    event &&
    event.start <= anchor &&
    event.start >= range.start &&
    event.end <= range.end &&
    (!range.part || (event.part && samePart(range.part, event.part)))
  ) {
    for (const s of statements(note.text)) {
      if (!definite(s) || retracted(note.text, s)) continue;
      const body = eventBody(note, s);
      if (!body || !eventClause(body)) continue;
      if (shared && !participated(note, body)) continue;
      const place = axis === 'places' ? placeIn(body) : undefined;
      if (axis === 'places' && !place) continue;
      const key = [
        event.start,
        event.end,
        event.part ?? '',
        !!event.approximate,
        place ? identity(place) : normalizedVisit(body),
      ].join('|');
      rows.push({
        day: event.start,
        key,
        kind: place ? 'place' : 'event',
        text: place ?? eventSentence(body, s),
        note,
      });
    }
  }
  if (rows.length || axis === 'places' || axis === 'happened') return rows;
  const day = savedInPeriod(note, range);
  if (!day) return [];
  const quotes = statements(note.text).filter((s) => {
    if (instruction(s)) return false;
    if (!request.topic) return true;
    const words = tokens(s);
    return request.topic.length > 0 && request.topic.every((word) => words.includes(word));
  });
  const first = quotes[0];
  if (!first) return [];
  const pair = quotes.slice(0, 2).join(' ');
  const quoted = note.text.includes(pair) ? pair : first;
  const key = ['saved', day, identity(note.text), event?.start, event?.end, event?.part].join('|');
  return [{ day, key, kind: 'saved', text: '“' + quoted + '”', note }];
}

function entryText(entry: Entry, tl: boolean) {
  const stamp =
    entry.kind === 'saved'
      ? (tl ? 'Itinala ' : 'Saved ') + formatDay(entry.day, false, tl ? 'fil-PH' : 'en-US')
      : dateLabel(entry.note.event!, false, tl);
  return stamp + ' · ' + entry.text;
}

// The persisted recap contains the exact source IDs and revisions. It never
// keeps a second summary or scans a wider scope when a chat is reopened.
export function recapSources(request: Request, notes: Memory[], now: number) {
  return notes.filter((note) => entries(request, note, now).length > 0);
}

function nextQuestion({ axis, range, tl }: Request) {
  if (range.part) return;
  const locale = tl ? 'fil-PH' : 'en-US';
  const first = formatDay(range.start, false, locale);
  const last = formatDay(range.end, false, locale);
  const sameMonth = range.start.slice(0, 7) === range.end.slice(0, 7);
  const short =
    sameMonth && /^(\D+) \d+, \d{4}$/u.test(first)
      ? first.replace(/, \d{4}$/u, '') + '–' + last.replace(/^\D+ /u, '')
      : undefined;
  const when =
    range.start === range.end
      ? (tl ? 'noong ' : 'on ') + first
      : short
        ? (tl ? 'noong ' : '') + short
        : (tl ? 'mula ' : 'from ') + first + (tl ? ' hanggang ' : ' to ') + last;
  const ask =
    axis === 'saved'
      ? tl
        ? 'Ano ang nangyari'
        : 'What happened'
      : tl
        ? 'Ano ang itinala ko'
        : 'What did I save';
  return ask + ' ' + when + '?';
}

export function recapAnswer(q: string, day: string, now: number, notes: Memory[]): Response {
  const request = recapRequest(q, day);
  if (!request) return { status: 'unknown', claims: [] };
  const { axis, range, tl } = request;
  const label = tl
    ? { combined: 'Buod', saved: 'Mga itinala', happened: 'Mga nangyari', places: 'Mga napuntahan' }
    : {
        combined: 'From your notes',
        saved: 'Memories saved',
        happened: 'Recorded events',
        places: 'Places you visited',
      };
  const period = range.part
    ? dateLabel(range, false, tl)
    : formatRange(range, false, tl ? 'fil-PH' : 'en-US');
  const title = label[axis] + ' · ' + period;
  const recap = {
    axis,
    range,
    title,
    heading: label[axis],
    period,
    followUp: nextQuestion(request),
  };
  const rows = notes
    .flatMap((n) => entries(request, n, now))
    .sort(
      (a, b) =>
        a.day.localeCompare(b.day) ||
        (a.note.created?.at ?? a.note.date) - (b.note.created?.at ?? b.note.date),
    );
  const grouped = new Map<string, Claim>();
  for (const row of rows) {
    const { key, kind, note } = row;
    const item = grouped.get(key) ?? { text: entryText(row, tl), kind, sources: [] };
    if (!item.sources.some((s) => s.id === note.id))
      item.sources.push({ id: note.id, revision: note.revision ?? 1 });
    grouped.set(key, item);
  }
  const claims = [...grouped.values()];
  if (!claims.length)
    return {
      status: 'unknown',
      claims,
      recap,
      reply:
        title +
        '\n' +
        (tl
          ? 'Wala akong nakitang tugmang tala para sa panahong ito.'
          : 'I couldn’t find matching records for this period.'),
    };
  return {
    status: 'answer',
    claims,
    recap,
    reply: [title, ...claims.map((c) => c.text)].join('\n'),
  };
}
