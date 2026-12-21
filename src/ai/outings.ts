import { localDay, type EventDate } from '../domain/dates.ts';
import { identity, matchesRole, relationQuery, relationship } from '../domain/facts.ts';
import type { Memory } from '../domain/memory.ts';
import { asksWhen, axisFor, filterTime, topicOf, travel, tripsFor } from './temporal.ts';
import { datedClause, location, normalized, roleDetails } from './support.ts';

// The identity and the shared activity need not have been saved on the same
// day. Resolve the role only inside the supplied chat/filter scope. Then check
// the date and the requested activity on the participating sentence itself.
// Called again at presentation time with only the original revision-bound IDs.
export function sharedOuting(
  memories: Memory[],
  question: string,
  range: EventDate | undefined,
  now: number,
  day = localDay(now),
) {
  const alias = relationQuery(question);
  if (
    axisFor(question) !== 'happened' ||
    !/\b(?:did (?:we|i)|ginawa|pumunta|nagpunta|kami|tayo|went|go|where|kailan|kelan)\b/iu.test(
      question,
    )
  )
    return;
  const withRole =
    alias &&
    new RegExp(
      '\\b(?:with (?:my|our) ' +
        alias.word +
        '|(?:kasama|with)(?: ang| si)? ' +
        alias.word +
        ' ko)\\b',
      'iu',
    );
  const role = alias && withRole?.test(question) ? alias : undefined;
  // A named participant must occur as a companion, not as a recipient,
  // a place name or an incidental word elsewhere in a personal note.
  const named =
    !role && !/^(?:who|sino)/iu.test(question)
      ? /\b(?:with|kasama(?: (?:ko|namin))?) (?:si )?([\p{L}'’-]+)\s*[?!.]*$/iu.exec(question)
      : undefined;
  if (!role && (!named || /^(?:me|her|him|you|us|them|niya|siya)$/iu.test(named[1]!))) return;
  const query = topicOf(question.replace(role ? withRole! : named![0], ' '));
  const pool = memories.filter((m) => !m.sample && (m.created?.at ?? m.date) <= now);
  const links = new Map<string, Memory>();
  if (role)
    for (const note of pool) {
      const link = relationship(note.text);
      if (link && matchesRole(role, link.subject)) links.set(identity(link.value), note);
    }
  const details: { event: Memory; sentence: string; link?: Memory }[] = [];
  if (links.size > 1) return { ambiguous: true, notes: [...links.values()].slice(0, 4), details };
  const [link] = links.values();
  const name = named?.[1] ?? (link && relationship(link.text)?.value);
  const candidates = range
    ? filterTime({ memories: pool, turns: [] }, query, query, range, now, day)
    : pool;
  const terms = normalized(query);
  const events = new Set<Memory>();
  for (const event of candidates) {
    if (event.event && event.event.start > day) continue;
    for (const item of roleDetails(event, question, role?.role, name)) {
      if (!item.outing) continue;
      const { sentence } = item;
      if ((range || asksWhen(question)) && !datedClause(event, sentence)) continue;
      if (travel(query) || location.test(query)) {
        if (!tripsFor(event, query).some((t) => t.evidence === sentence)) continue;
      } else {
        const words = normalized(sentence);
        if (terms.some((term) => !words.includes(term))) continue;
      }
      events.add(event);
      details.push({ event, sentence, link: item.named && event !== link ? link : undefined });
    }
  }
  if (link && details.some((item) => item.link)) events.add(link);
  return { ambiguous: false, notes: [...events], details };
}
