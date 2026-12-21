import { datesFor, discussionDay, type Axis } from '../domain/chronology.ts';
import { formatRange, formatStamp, localDay, type DayRange } from '../domain/dates.ts';
import { usesFilipino } from '../domain/intent.ts';
import type { Memory, Turn } from '../domain/memory.ts';
import { currentEvidence, type Response } from './answers.ts';
import { companionNames } from './support.ts';
import { asksCompany, asksWhen, axisFor, tripsFor } from './temporal.ts';

export function separator(turn: Turn, older?: Turn) {
  const day = discussionDay(turn);
  return older && discussionDay(older) === day ? undefined : day;
}

// The inverted fast path keeps the latest exchange in view in a long chat.
// TalkBack follows the native children, independent of the inversion transform.
export function chatLayout(turns: Turn[], reader: boolean) {
  const rows = reader ? turns : turns.slice().reverse();
  return {
    rows,
    latest: reader ? rows.length - 1 : 0,
    day: (index: number) => separator(rows[index]!, rows[index + (reader ? -1 : 1)]),
  };
}

export function clockTime(turn: Turn) {
  const offset = turn.local?.offset;
  return new Date(turn.date + (offset ?? 0) * 60000).toLocaleTimeString(undefined, {
    ...(offset === undefined ? {} : { timeZone: 'UTC' }),
    hour: 'numeric',
    minute: '2-digit',
  });
}
export type SourceDate = { axis: Axis; range: DayRange; label: string };
export function sourceDates(note: Memory): SourceDate[] {
  const result: SourceDate[] = [];
  for (const axis of ['happened', 'saved', 'edited'] as const) {
    const range = datesFor(note, axis);
    if (!range) continue;
    const stamp = axis === 'saved' ? note.created : note.edited;
    result.push({
      axis,
      range,
      label:
        axis === 'happened'
          ? 'Happened ' + (note.event?.approximate ? 'around ' : '') + formatRange(range)
          : (axis === 'saved' ? 'Saved ' : 'Edited ') + formatStamp(stamp!),
    });
  }
  return result;
}

// Offer a question only when the current note contains the corresponding
// field. The composer still routes it through the same scoped search as typing.
export function followUp(turn: Turn, notes: Memory[]) {
  const note = notes[0];
  if (!note || note.sample || notes.length !== 1 || turn.method === 'edited') return;
  if (turn.question && !currentEvidence(turn, notes)) return;
  const q = turn.question ?? '';
  const tl = usesFilipino(q || note.text);
  const company = tl ? 'Sino ang kasama ko?' : 'Who was with me?';
  if (!asksCompany(q) && companionNames(note, company, false).length) return company;
  if (
    (!asksWhen(q) || axisFor(q) !== 'happened') &&
    note.event &&
    note.event.start <= (turn.local?.day ?? localDay(turn.date))
  ) {
    const trips = tripsFor(note, '');
    if (trips.length === 1 && trips[0]?.dated)
      return tl ? 'Kailan ako pumunta doon?' : 'When did I go there?';
  }
  if (note.created && q && axisFor(q) !== 'saved')
    return tl ? 'Kailan ko ito itinala?' : 'When did I save that?';
}

// A source quotation can contain newlines. Its clauses must stay together,
// even when the screen is drawing a long multi-record response incrementally.
export function replyParts({ reply, claims, status }: Response): string[] {
  if (!reply) return [];
  if (status === 'answer' && claims.length > 1) {
    const lines = [...new Set(claims.map((c) => c.text))];
    if (lines.join('\n') === reply) return lines;
  }
  return [reply];
}
