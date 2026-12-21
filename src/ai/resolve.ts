import { residenceQuery, resolveHome } from '../domain/residence.ts';
import { sharedOuting } from './outings.ts';
import { recapRequest, recapSources } from './recaps.ts';
import { recentTurn } from '../domain/references.ts';
import { localDay } from '../domain/dates.ts';
import { readDate } from '../domain/temporal.ts';
import { metadata } from '../domain/metadata.ts';
import { visits } from '../domain/visits.ts';
import {
  asksCompany,
  asksWhen,
  axisFor,
  filterTime,
  genericTime,
  pointsThere,
  topicOf,
  travel,
  tripReference,
} from './temporal.ts';
import { fact, identity, matchesRole, relationship, relationQuery } from '../domain/facts.ts';
import type { Library, Memory, Turn } from '../domain/memory.ts';
import { tokens } from '../search/tokens.ts';
import type { Hit, Retrieval } from '../search/index.ts';
import {
  birthday,
  companionNames,
  companionTerms,
  identityQuestion,
  likes,
  matchingClauses,
  overview,
  personName,
  pronouns,
  relevant,
  roleDetails,
  sameName,
} from './support.ts';

type Resolved = { hits: Hit[]; method?: Turn['method']; selection?: Turn['selection'] };
type Time = 'yesterday' | 'today' | 'latest' | 'previous';
const periods: [Time, RegExp][] = [
  ['yesterday', /\b(yesterday|kahapon)\b/i],
  ['today', /\b(today|ngayong araw)\b/i],
  [
    'previous',
    /\b(previous(?:ly)?|before(?: that)?|prior|earlier|dati|noong una|nakaraan|bago (?:iyon|yun|ito))\b/i,
  ],
  [
    'latest',
    /\b(right now|now|current(?:ly)?|latest|most recent(?:ly)?|ngayon|pinakabago|huling|huli|last(?: time)?)\b/i,
  ],
];
export function period(input: string) {
  return periods.find(([, matcher]) => matcher.test(input))?.[0];
}
export function unordered(input: string) {
  const qualifier = periods.slice(2).find(([, re]) => re.test(input));
  return qualifier ? input.replace(qualifier[1], ' ').replace(/\s+/gu, ' ').trim() : input;
}
export function calendarRange(now: number, daysAgo: number) {
  // Local midnights, including 23/25-hour days and month boundaries.
  const d = new Date(now);
  const day = d.getDate() - daysAgo;
  const boundary = (date: number) => new Date(d.getFullYear(), d.getMonth(), date).getTime();
  return [boundary(day), boundary(day + 1)] as const;
}
function asHit(note: Memory): Hit {
  return { id: note.id, score: 1, method: 'keyword' };
}
type Finder = Pick<Retrieval, 'find'>;

function byPerson(
  question: string,
  memories: Memory[],
  search: Finder,
  previous?: Memory,
): Resolved | undefined {
  const alias = relationQuery(question);
  const mentioned = !alias && pronouns.test(question);
  const lastName = mentioned && previous && !previous.sample ? personName(previous) : undefined;
  if (!alias && !lastName) return;
  const pool = memories.filter((m) => !m.sample);
  const relationships = alias
    ? pool.filter((m) => matchesRole(alias, relationship(m.text)?.subject ?? ''))
    : [];
  const names = new Map(relationships.map((m) => [identity(relationship(m.text)!.value), m]));
  if (names.size > 1)
    return { hits: [...names.values()].slice(0, 4).map(asHit), method: 'relationship' };
  if (alias && overview.test(question) && !identityQuestion.test(question)) {
    const link = relationships[0];
    const name = link && relationship(link.text)?.value;
    const details = pool.filter(
      (m) => m !== link && roleDetails(m, question, alias.role, name).length,
    );
    return { hits: (link ? [link, ...details] : details).map(asHit), method: 'relationship' };
  }
  if (alias && !relationships.length) return;
  const evidence =
    relationships[0] ?? (previous && relationship(previous.text) ? previous : undefined);
  const name = lastName ?? (evidence && relationship(evidence.text)?.value);
  if (!name) return;
  if (alias && evidence && identityQuestion.test(question))
    return { hits: [asHit(evidence)], method: 'relationship' };
  const all = overview.test(question);
  const expanded = all
    ? name
    : alias
      ? question.replace(new RegExp('\\b' + alias.word + '\\b', 'i'), name)
      : question.replace(pronouns, name);
  const eligible = pool.filter((m) => {
    const person = personName(m);
    if (person && !sameName(person, name)) return false;
    if (!person && !tokens(m.text).includes(tokens(name)[0] ?? '')) return false;
    if (likes.test(question) && !likes.test(m.text)) return false;
    if (birthday.test(question) && !birthday.test(m.text)) return false;
    return all || matchingClauses(m, expanded).length > 0;
  });
  const hits = search.find(expanded, eligible, 4);
  if (!hits.length) return { hits: [], method: mentioned ? 'context' : undefined };
  if (evidence && !hits.some((hit) => hit.id === evidence.id)) hits.push(asHit(evidence));
  return { hits, method: evidence ? 'relationship' : hits[0]?.method };
}

export const repeated = /\b(?:did (?:it|that)|do (?:it|that)|ginawa (?:ko )?(?:ito|iyon|yun))\b/iu;
function ordered(
  input: string,
  memories: Memory[],
  previous: Memory | undefined,
  search: Finder,
  now: number,
): Resolved {
  const time = period(input);
  let query = unordered(input);
  if (previous && !previous.sample && /\b(it|that|iyon|yun|ito)\b/i.test(query)) {
    const object = fact(previous.text);
    if (object?.kind === 'location')
      query = query.replace(/\b(it|that|iyon|yun|ito)\b/i, object.subject);
    if (repeated.test(query)) {
      const trips = visits(previous.text);
      const actions = metadata(previous).activities;
      if (trips.length === 1) query = 'visit ' + trips[0]!.place;
      else if (actions.length === 1) query = actions[0]!.text;
      else return { hits: [], method: 'context' };
    }
  }
  const axis = axisFor(input);
  const event = axis === 'happened' && (travel(query) || asksWhen(input) || repeated.test(input));
  function order(m: Memory) {
    if (event) return m.event ? Date.parse(m.event.start + 'T00:00:00Z') : -1;
    return axis === 'edited' ? (m.edited?.at ?? -1) : (m.created?.at ?? m.date);
  }
  const pool = memories.filter(
    (m) => !m.sample && order(m) >= 0 && (!event || m.event!.start <= localDay(now)),
  );
  const hits = search.find(axis === 'happened' ? query : topicOf(query), pool, 5, true, {
    order,
    accept: (m) => relevant(m, query, event),
  });
  const dates = new Map(pool.map((m) => [m.id, order(m)]));
  const distinct = [...new Set(hits.map((hit) => dates.get(hit.id)))];
  const target = distinct[time === 'previous' ? 1 : 0];
  return {
    hits:
      target === undefined ? [] : hits.filter((hit) => dates.get(hit.id) === target).slice(0, 4),
  };
}

export function resolve(
  state: Library,
  input: string,
  chat: string,
  search: Finder,
  now: number,
): Resolved | undefined {
  const prior = recentTurn(state.turns, chat);
  const home = residenceQuery(input);
  if (home) {
    const resolved = resolveHome(home, state.memories, prior);
    return {
      hits: resolved.notes.map(asHit),
      method: pronouns.test(home.who) ? 'context' : 'keyword',
    };
  }
  let previous =
    prior?.source && (!prior.related?.length || prior.method === 'relationship')
      ? state.memories.find((m) => m.id === prior.source)
      : undefined;
  if (
    prior?.source &&
    prior.method === 'relationship' &&
    prior.related?.length &&
    pronouns.test(input)
  ) {
    const ids = new Set([prior.source, ...prior.related]);
    const roles = state.memories.filter((m) => ids.has(m.id) && relationship(m.text));
    previous = roles.length === 1 ? roles[0] : undefined;
  }
  const anchor = localDay(now);
  const when = readDate(input, anchor);
  const recap = recapRequest(input, anchor, when);
  if (recap) return { hits: recapSources(recap, state.memories, now).map(asHit), method: 'recap' };
  if (when.kind === 'ambiguous') return { hits: [], method: 'calendar' };
  const dated = when.kind === 'date';
  const bare = dated ? when.rest : input;
  const outing = sharedOuting(state.memories, bare, dated ? when.event : undefined, now, anchor);
  if (outing) return { hits: outing.notes.map(asHit), method: 'relationship' };
  const pool = dated ? filterTime(state, input, bare, when.event, now) : state.memories;
  if ((pointsThere(bare) && travel(bare)) || when.kind === 'reference' || tripReference(bare))
    return {
      hits:
        previous &&
        !previous.sample &&
        pool.includes(previous) &&
        visits(previous.text).length === 1
          ? [asHit(previous)]
          : [],
      method: 'context',
    };
  if (asksCompany(input)) {
    const specific = companionTerms(bare).length > 0;
    const options =
      dated || specific
        ? pool.filter((m) => !m.sample && companionNames(m, bare, dated).length)
        : previous && !previous.sample
          ? [previous]
          : [];
    return {
      hits: options.slice(0, 4).map(asHit),
      method: dated ? 'calendar' : specific ? 'keyword' : 'context',
    };
  }
  if (!dated && period(input)) return ordered(input, pool, previous, search, now);
  if (asksWhen(input) && genericTime(bare))
    return {
      hits: previous && !previous.sample && pool.includes(previous) ? [asHit(previous)] : [],
      method: 'context',
    };
  if (dated || (asksWhen(input) && axisFor(input) !== 'happened')) {
    if (genericTime(bare)) return { hits: pool.slice(0, 5).map(asHit), method: 'calendar' };
    const event = axisFor(input) === 'happened';
    const query = event ? bare : topicOf(bare);
    return (
      byPerson(query, pool, search) ?? {
        hits: search.find(query, pool, 5, false, {
          accept: (m) => relevant(m, query, event && !!m.event),
        }),
      }
    );
  }
  return byPerson(input, pool, search, previous);
}
