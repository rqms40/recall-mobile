import { readDate } from '../domain/temporal.ts';
import { formatStamp, localDay, type EventDate } from '../domain/dates.ts';
import type { Query } from '../domain/filters.ts';
import { identity } from '../domain/facts.ts';
import { usesFilipino } from '../domain/intent.ts';
import type { Memory, Turn } from '../domain/memory.ts';
import { eventClause } from '../domain/metadata.ts';
import { futureDate, retracted } from '../domain/qualifiers.ts';
import type { Claim, Response } from './answers.ts';
import { participated, placeIn } from './recaps.ts';
import { eventBody, eventSentence } from './sentences.ts';
import { datedClause, definite, instruction, statements } from './support.ts';
import { dateLabel, samePart } from './temporal.ts';

function selectionKind(question: string) {
  const q = question.trim().replace(/[?!.]+$/u, '');
  if (/^(?:where did we go(?: together)?|saan (?:kami|tayo) pumunta)$/iu.test(q)) return 'places';
  if (/^(?:what did we do(?: together)?|ano(?:ng| ang) ginawa (?:namin|natin))$/iu.test(q))
    return 'joint';
  if (/^(?:what (?:happened|did I do)|ano(?:ng| ang) (?:nangyari|ginawa ko))$/iu.test(q))
    return 'events';
  if (/^(?:what did I save|ano(?:ng| ang) (?:itinala|sinulat|nai?-?save) ko)$/iu.test(q))
    return 'saved';
  if (
    /^(?:what do you remember|show (?:me )?(?:these|everything|all)|tell me about (?:these|them))$/iu.test(
      q,
    )
  )
    return 'all';
}
type Kind = NonNullable<ReturnType<typeof selectionKind>>;

// A people or place filter matches a whole memory in the library. For a
// shared activity question the same participant and place must qualify the
// relevant sentence. Never attach a neighbouring solo activity to the group.
function entries(note: Memory, kind: Kind, day: string, range?: EventDate, scope?: Query) {
  const list = statements(note.text);
  if (kind === 'saved' || kind === 'all') {
    if (kind === 'saved' && !note.created) return [];
    const safe = list.filter((s) => !instruction(s));
    if (!safe.length) return [];
    const label = note.created ? 'Saved ' + formatStamp(note.created) : 'Your note';
    const excerpt =
      safe.length === list.length
        ? '“' + note.text + '”'
        : safe.map((text) => '“' + text + '”').join(' ');
    return [{ index: 0, text: label + ' · ' + excerpt, kind: 'saved' as const }];
  }
  const rows = [];
  for (const [index, s] of list.entries()) {
    if (!definite(s) || retracted(note.text, s)) continue;
    const dated = datedClause(note, s);
    const event = dated ? note.event : undefined;
    if (
      range &&
      (!event ||
        event.start < range.start ||
        event.end > range.end ||
        (range.part && (!event.part || !samePart(range.part, event.part))))
    )
      continue;
    if (
      (event && event.start > day) ||
      (event?.basis !== 'manual' && futureDate(s, note.created?.day))
    )
      continue;
    if (scope?.axis === 'happened' && scope.range && scope.range !== 'unknown' && !dated) continue;
    const body = dated ? eventBody(note, s) : s;
    if (!body || !eventClause(body)) continue;
    if (kind !== 'events' && !participated(note, body, scope?.people)) continue;
    const place = placeIn(body);
    if (kind === 'places' && !place) continue;
    if (
      scope?.places?.length &&
      (!place || !scope.places.some((value) => identity(value) === identity(place)))
    )
      continue;
    const date = event ? dateLabel(event, false) : 'No event date';
    const detail = kind === 'places' ? place : eventSentence(body, s);
    if (detail)
      rows.push({
        index,
        text: date + ' · ' + detail,
        kind: kind === 'places' ? ('place' as const) : ('event' as const),
      });
  }
  return rows;
}

function request(q: string, day: string): { kind: Kind; range?: EventDate } | undefined {
  const time = readDate(q, day);
  if (time.kind === 'date') {
    const kind = selectionKind(time.rest);
    if (kind === 'joint' || kind === 'places') return { kind, range: time.event };
    return;
  }
  const kind = selectionKind(q);
  return kind && { kind };
}

export function scopedQuestion(q: string, memories: Memory[], now: number, scope?: Query) {
  const day = localDay(now);
  const input = request(q, day);
  if (!input) return;
  const hits = [];
  const selection = [];
  for (const note of memories) {
    const items = entries(note, input.kind, day, input.range, scope);
    if (!items.length) continue;
    hits.push({ id: note.id, method: 'keyword' as const, score: 1 });
    selection.push(items.map((row) => row.index));
  }
  return { hits, method: 'filtered' as const, selection: hits.length ? selection : undefined };
}

export function selectedAnswer(
  turn: Turn,
  question: string,
  notes: Memory[],
  day: string,
): Response {
  const input = request(question, day);
  const claims: Claim[] = [];
  if (!input || !turn.selection || turn.selection.length !== notes.length)
    return { status: 'unknown', claims };
  for (const [i, note] of notes.entries()) {
    const indexes = turn.selection[i];
    const wanted = new Set(indexes);
    const items = entries(note, input.kind, day, input.range).filter((row) =>
      wanted.has(row.index),
    );
    if (!items.length || items.length !== indexes?.length) return { status: 'stale', claims: [] };
    for (const { kind, text } of items)
      claims.push({ kind, text, sources: [{ id: note.id, revision: note.revision ?? 1 }] });
  }
  const reply = claims.map((c) => c.text).join('\n');
  if (claims.length <= 3) return { status: 'answer', claims, reply };
  const tl = usesFilipino(question);
  const heading = tl ? 'Mula sa mga pinili mo' : 'From your selection';
  const period = tl ? claims.length + ' tala' : claims.length + ' entries';
  const title = heading + ' · ' + period;
  return {
    status: 'answer',
    claims,
    reply: title + '\n' + reply,
    recap: { axis: 'selection', heading, period, title },
  };
}
