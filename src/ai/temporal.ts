import { labeledDay } from '../domain/datePatterns.ts';
import { discussionOf, inRange, type Axis } from '../domain/chronology.ts';
import {
  formatRange,
  formatStamp,
  localDay,
  type DayRange,
  type EventDate,
} from '../domain/dates.ts';
import { fact } from '../domain/facts.ts';
import type { Library, Memory, Turn } from '../domain/memory.ts';
import { usesFilipino } from '../domain/intent.ts';
import { readDate } from '../domain/temporal.ts';
import { destination, visitedPerson, visits } from '../domain/visits.ts';
import { canonical, tokens } from '../search/tokens.ts';

export function axisFor(question: string): Axis | 'discussed' {
  if (
    /\b(?:edit(?:ed)?|modify|modified|correct(?:ed)?|update[ds]?|change[ds]?|binago|inayos|in-?edit)\b/iu.test(
      question,
    )
  )
    return 'edited';
  if (
    /\b(?:(?:tell|told|say to|mention(?:ed)?(?: to)?) you|we (?:discuss|talk)(?:ed)?|(?:sinabi|nasabi|i?kinuwento|nabanggit) (?:ko|namin|natin)|(?:ko|namin|natin) (?:(?:ito|iyon|yun|yan) )?(?:sinabi|nasabi|i?kinuwento|nabanggit)|napag-usapan)\b/iu.test(
      question,
    )
  )
    return 'discussed';
  if (
    /\b(?:sav(?:e|ed|ing)|record(?:ed)?|wrote|write|noted|notes?|memories|(?:sinulat|isinulat)|itinala|na-?save|nai-?save|tinandaan)\b/iu.test(
      question,
    )
  )
    return 'saved';
  return 'happened';
}
export const asksWhen = (q: string) =>
  /\b(?:when|what (?:time|day|date)|which (?:day|date)|kailan|kelan|anong (?:araw|oras|petsa)|last time)\b/iu.test(
    q,
  );
export const asksCompany = (q: string) =>
  /\b(?:who (?:was|were|went|joined|came|did (?=.*\b(?:with|meet|accompany)\b)|accompanied|(?:ang )?kasama)|who(?:['’]s| is) with|with who[m]?|sino(?:ng)? (?:ang |ba )?(?:mga )?(?:kasama|sumama)|sino ang kasama)\b/iu.test(
    q,
  );
export const travel = (q: string) =>
  /\b(?:go|went|gone|been|visit(?:ed)?|travel(?:l)?ed|pumunta|nagpunta|dumaan|bumisita|nakapunta)\b/iu.test(
    q,
  );
export const pointsThere = (q: string) => /\b(?:there|doon|dun|roon)\b/iu.test(q);
export const tripReference = (q: string) =>
  axisFor(q) !== 'happened' &&
  /\b(?:this|that) (?:trip|visit|outing|journey)[?!.]*$/iu.test(q) &&
  genericTime(q.replace(/\b(?:this|that) (?:trip|visit|outing|journey)[?!.]*$/iu, ''));
export function topicOf(query: string) {
  const axis = axisFor(query);
  // Omit conversational recipients only when asking about a discussion.
  // A named third person or a detail in another question remains required.
  if (axis === 'discussed') {
    query = query.replace(/\b(?:sa (?:iyo|inyo)(?: mismo)?|sa['’]yo|sayo)\b/giu, ' ');
  }
  if (axis !== 'happened') {
    query = query.replace(
      /\b(?:mga )?(?:tala|note|memory) (?:tungkol (?:sa|kay)|about|regarding)\b/giu,
      ' ',
    );
  }
  return query
    .replace(
      /\b(?:sav(?:e|ed)|noted|notes?|memories|memory|record(?:ed)?|wrote|write|edit(?:ed)?|modify|modified|correct(?:ed)?|change[ds]?|update[ds]?|tell|told|talk(?:ed)?|mention(?:ed)?|say|discuss(?:ed)?|sinabi|nasabi|i?kinuwento|nabanggit|napag-usapan|(?:sinulat|isinulat)|itinala|na-?save|nai-?save|tinandaan|binago|in-?edit|happened|nangyari|ginawa|araw|petsa|oras|day|time|date|then|iyon|yun|doon|roon|there|together)\b/giu,
      ' ',
    )
    .replace(/\s+/gu, ' ')
    .trim();
}
export function genericTime(query: string) {
  return !tokens(
    topicOf(query).replace(
      /\b(?:about|anything|everything|ever|can|list|tell|give|show|all|our|we|tayo|natin|yung|that)\b/giu,
      '',
    ),
  ).length;
}
// A note can contain two independent visits. A date next to one of
// those destinations only answers a question about that visit.
export function tripsFor(note: Pick<Memory, 'text' | 'event' | 'created'>, query: string) {
  const trips = visits(
    note.text,
    note.event?.basis === 'manual' ? undefined : (note.event?.reference?.day ?? note.created?.day),
  );
  const place = destination(query);
  const requested = place ? tokens(place) : [];
  const required = tokens(query.replace(/\bover there\b/iu, 'there')).filter(
    (w) =>
      canonical(w) !== 'go' &&
      !['there', 'doon', 'dun', 'roon', 'nung', 'noong', 'did', 'ginawa', 'iyon', 'yun'].includes(
        w,
      ),
  );
  return trips
    .filter((trip) => {
      if (/\b(?:where|saan|nasaan|san|nasan)\b/iu.test(query) && visitedPerson(trip.place))
        return false;
      const terms = tokens(trip.evidence);
      if (!required.every((word) => terms.includes(word))) return false;
      if (!place) return true;
      const here = tokens(trip.place);
      return requested.length
        ? requested.every((w) => here.includes(w))
        : trip.place.toLowerCase() === place.toLowerCase();
    })
    .map((trip) => ({
      ...trip,
      dated:
        !!note.event &&
        (note.event.phrase ? trip.evidence.includes(note.event.phrase) : trips.length === 1),
    }));
}
export function filterTime(
  state: Library,
  question: string,
  query: string,
  range: EventDate,
  now: number,
  day = localDay(now),
) {
  const axis = axisFor(question);
  const available = state.memories.filter((m) => !m.sample && (m.created?.at ?? m.date) <= now);
  const exact = available.filter((m) => {
    if (axis === 'discussed') return !!discussionOf(state.turns, m.id, now, range);
    if (axis === 'edited' && (m.edited?.at ?? Infinity) > now) return false;
    if (!inRange(m, axis, range)) return false;
    if (axis === 'happened') {
      if (!m.event || m.event.start > day) return false;
      if (
        ['month', 'week', 'weekend'].includes(m.event.precision) &&
        (m.event.start < range.start || m.event.end > range.end)
      )
        return false;
      if (range.part && (!m.event?.part || !samePart(range.part, m.event.part))) return false;
      if (travel(query) && !tripsFor(m, query).some((t) => t.dated)) return false;
    }
    return true;
  });
  // An undated position is useful only as a record made on that day. It is
  // identified as such in the reply and never included in an event list.
  if (
    axis === 'happened' &&
    !exact.length &&
    !range.part &&
    /\b(?:where|nasaan|saan|nasan)\b/iu.test(query) &&
    !travel(query)
  ) {
    return available.filter(
      (m) =>
        m.event === undefined && fact(m.text)?.kind === 'location' && inRange(m, 'saved', range),
    );
  }
  return exact;
}
export function samePart(a: string, b: string) {
  return (
    a === b ||
    a === 'earlier' ||
    (['night', 'evening'].includes(a) && ['night', 'evening'].includes(b))
  );
}
export function dateLabel(event: EventDate, full = true, tl = false) {
  if (tl) {
    const parts = {
      morning: ' ng umaga',
      afternoon: ' ng hapon',
      night: ' ng gabi',
      evening: ' ng gabi',
      earlier: '',
    };
    return (
      (event.approximate ? 'bandang ' : '') +
      formatRange(event, full, 'fil-PH') +
      (event.part ? parts[event.part] : '')
    );
  }
  return (
    (event.approximate ? 'around ' : '') +
    formatRange(event, full) +
    (event.part && event.part !== 'earlier'
      ? event.part === 'night'
        ? ' at night'
        : ' in the ' + event.part
      : '')
  );
}

export function timeAnswer(m: Memory, turn: Turn, history: Turn[], range?: DayRange) {
  const q = turn.question!;
  const axis = axisFor(q);
  const tl = usesFilipino(q);
  if (tl) {
    if (axis === 'discussed') {
      const source = discussionOf(history, m.id, turn.date, range);
      if (!source) return 'Hindi ko makita ang orihinal na mensahe.';
      return (
        'Sinabi mo ito noong ' +
        formatStamp({ at: source.date, ...source.local }, 'fil-PH') +
        (source.local ? '' : ' (sa kasalukuyan mong time zone)') +
        '.'
      );
    }
    if (axis === 'edited')
      return m.edited
        ? 'Huli mo itong binago noong ' + formatStamp(m.edited, 'fil-PH') + '.'
        : 'Wala akong nakitang petsa ng pagbabago.';
    if (axis === 'saved')
      return m.created
        ? 'Itinala mo ito noong ' + formatStamp(m.created, 'fil-PH') + '.'
        : 'Hindi ko makita ang unang petsa ng pag-save.';
  }
  if (axis === 'discussed') {
    const source = discussionOf(history, m.id, turn.date, range);
    if (!source) return 'I can’t find the original message for that memory.';
    const stamp = formatStamp({ at: source.date, ...source.local });
    return (
      'You told me on ' +
      stamp +
      (source.local ? '' : ' (shown in your current time zone)') +
      '.' +
      (m.event && !tripReference(q) ? ' The event was ' + dateLabel(m.event) + '.' : '')
    );
  }
  if (axis === 'edited')
    return m.edited
      ? 'You last edited this on ' + formatStamp(m.edited) + '.'
      : 'I don’t have an edit time for that memory.';
  if (axis === 'saved')
    return m.created
      ? 'You saved this on ' + formatStamp(m.created) + '.'
      : 'I don’t have the original save date for this note.';
}

export function temporalReply(turn: Turn, notes: Memory[]) {
  if (turn.method === 'edited') return;
  const q = turn.question;
  const note = notes[0];
  if (!q && note && !note.sample) {
    if (note.event) return 'Saved. I have the event down for ' + dateLabel(note.event) + '.';
    if (note.event === undefined && readDate(note.text, note.created?.day).kind === 'ambiguous')
      return 'Saved without an event date. Which day did you mean? You can set it in the original.';
  }
  if (!q || note?.sample) return;
  const when = readDate(q, turn.local?.day ?? localDay(turn.date));
  if (when.kind === 'ambiguous') {
    const tl = usesFilipino(q);
    if (labeledDay(when.phrase))
      return tl
        ? 'Pakisuri ang araw at petsa sa “' + when.phrase + '”. Aling petsa ang ibig mong sabihin?'
        : 'Please check the weekday and date in “' + when.phrase + '”. Which date did you mean?';
    return tl
      ? 'Anong petsa ang tinutukoy mo sa “' + when.phrase + '”? Isulat ang buwan, araw at taon.'
      : 'Which date did you mean by “' + when.phrase + '”? A month, day and year would help.';
  }
  const range = when.kind === 'date' ? when.event : undefined;
  if (!note) {
    if (pointsThere(q) && travel(q)) return 'Which place do you mean?';
    if (asksCompany(q)) return 'I don’t see who came along. Do you remember their name?';
    if (range) return 'I couldn’t find a matching record for ' + dateLabel(range, false) + '.';
    if (asksWhen(q) && genericTime(q)) return 'Which memory did you mean?';
    return;
  }
}
