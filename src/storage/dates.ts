import {
  stamp,
  validDay,
  validRange,
  type EventDate,
  type LocalClock,
  type Stamp,
} from '../domain/dates.ts';
import { sameCategories, type Memory, type Turn } from '../domain/memory.ts';
import { interpretNote } from '../domain/temporal.ts';
import type { Database } from './database.ts';

// Separate tables let an old record remain genuinely undated. Existing IDs,
// ciphertext keys, FTS content and source relationships are left in place.
export const dateSchema = `
CREATE TABLE IF NOT EXISTS memory_dates(
 memory_id TEXT PRIMARY KEY NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
 created_at INTEGER, saved_day TEXT, saved_zone TEXT, saved_offset INTEGER,
 edited_at INTEGER, edited_day TEXT, edited_zone TEXT, edited_offset INTEGER,
 happened_from TEXT, happened_to TEXT, event_json TEXT,
 CHECK((happened_from IS NULL AND happened_to IS NULL) OR
       (happened_from IS NOT NULL AND happened_to IS NOT NULL AND happened_from<=happened_to))
);
CREATE INDEX IF NOT EXISTS by_saved_day ON memory_dates(saved_day,created_at);
CREATE INDEX IF NOT EXISTS by_edited_day ON memory_dates(edited_day,edited_at);
CREATE INDEX IF NOT EXISTS by_event_start ON memory_dates(happened_from,happened_to);
CREATE INDEX IF NOT EXISTS by_event_end ON memory_dates(happened_to,happened_from);
CREATE TABLE IF NOT EXISTS turn_dates(
 turn_id TEXT PRIMARY KEY NOT NULL REFERENCES turns(id) ON DELETE CASCADE,
 day TEXT NOT NULL, zone TEXT NOT NULL, offset INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS by_discussion_day ON turn_dates(day);
DROP TRIGGER IF EXISTS invalidate_answers;
CREATE TRIGGER invalidate_answers AFTER UPDATE OF revision,text ON memories
 WHEN old.revision<>new.revision OR old.text<>new.text BEGIN
 DELETE FROM embeddings WHERE memory_id=new.id;
 DELETE FROM excerpts WHERE turn_id IN (SELECT turn_id FROM sources WHERE memory_id=new.id);
END;`;

// The original chat save used one ID for both the turn and its new note.
// A later replacement used a fresh turn ID. A legacy timestamp alone might
// reflect an edit. It never tells us the original time zone or event date.
export const recoverOrigins = `
INSERT OR IGNORE INTO memory_dates(memory_id,created_at,edited_at)
SELECT m.id,t.date,CASE WHEN m.date>t.date THEN m.date END FROM memories m
JOIN sources s ON s.memory_id=m.id AND s.position=0 AND s.turn_id=m.id
JOIN turns t ON t.id=s.turn_id
WHERE t.question IS NULL AND m.sample=0 AND t.date<=m.date;`;

type Row = {
  memory_id: string;
  created_at: number | null;
  saved_day: string | null;
  saved_zone: string | null;
  saved_offset: number | null;
  edited_at: number | null;
  edited_day: string | null;
  edited_zone: string | null;
  edited_offset: number | null;
  happened_from: string | null;
  happened_to: string | null;
  event_json: string | null;
};

function check(value: unknown): asserts value {
  if (!value) throw Error('Invalid date metadata');
}
function clock(day: string | null, zone: string | null, offset: number | null): LocalClock {
  check(validDay(day) && typeof zone === 'string' && zone.length > 0 && zone.length <= 128);
  check(typeof offset === 'number' && Number.isInteger(offset) && Math.abs(offset) <= 14 * 60);
  return { day, zone, offset };
}
function instant(
  at: number | null,
  day: string | null,
  zone: string | null,
  offset: number | null,
): Stamp | undefined {
  const unknown = day === null && zone === null && offset === null;
  if (at === null) {
    check(unknown);
    return;
  }
  check(Number.isSafeInteger(at) && at >= 0 && at <= 8640000000000000);
  if (unknown) return { at };
  const local = clock(day, zone, offset);
  check(new Date(at + local.offset * 60000).toISOString().startsWith(local.day));
  return { at, ...local };
}
function validate(value: EventDate, text: string) {
  check(typeof value === 'object' && validRange(value));
  check(['manual', 'relative', 'absolute'].includes(value.basis));
  check(['day', 'week', 'weekend', 'month', 'range'].includes(value.precision));
  check(value.precision !== 'day' || value.start === value.end);
  check(
    value.basis === 'manual'
      ? value.phrase === undefined
      : typeof value.phrase === 'string' && !!value.phrase && text.includes(value.phrase),
  );
  if (value.reference !== undefined) {
    check(value.reference?.day && value.basis !== 'manual');
    fields(value.reference);
  }
  check(value.approximate === undefined || typeof value.approximate === 'boolean');
  check(
    value.part === undefined ||
      ['morning', 'night', 'earlier', 'afternoon', 'evening'].includes(value.part),
  );
}
export function readDates(db: Database, memories: Memory[], turns: Turn[]) {
  const values = new Map(memories.map((m) => [m.id, m]));
  for (const row of db.getAllSync<Row>('SELECT * FROM memory_dates')) {
    const m = values.get(row.memory_id);
    check(m);
    const created = instant(row.created_at, row.saved_day, row.saved_zone, row.saved_offset);
    const edited = instant(row.edited_at, row.edited_day, row.edited_zone, row.edited_offset);
    if (created) m.created = created;
    if (edited) m.edited = edited;
    if (row.event_json !== null) {
      const event: EventDate | null = JSON.parse(row.event_json);
      if (event !== null) validate(event, m.text);
      m.event = event;
    }
    check(
      (m.event?.start ?? null) === row.happened_from && (m.event?.end ?? null) === row.happened_to,
    );
  }
  const history = new Map(turns.map((t) => [t.id, t]));
  for (const row of db.getAllSync<LocalClock & { turn_id: string }>('SELECT * FROM turn_dates')) {
    const t = history.get(row.turn_id);
    check(t);
    t.local = clock(row.day, row.zone, row.offset);
    instant(t.date, row.day, row.zone, row.offset);
  }
}

function fields(value?: Stamp) {
  const parts = [
    value?.at ?? null,
    value?.day ?? null,
    value?.zone ?? null,
    value?.offset ?? null,
  ] as const;
  instant(...parts);
  return parts;
}
export function writeDates(db: Database, m: Memory) {
  if (!m.created && !m.edited && m.event === undefined) return;
  if (m.event) validate(m.event, m.text);
  db.runSync(
    `INSERT OR REPLACE INTO memory_dates(
    memory_id,created_at,saved_day,saved_zone,saved_offset,edited_at,edited_day,edited_zone,edited_offset,
    happened_from,happened_to,event_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    m.id,
    ...fields(m.created),
    ...fields(m.edited),
    m.event?.start ?? null,
    m.event?.end ?? null,
    m.event === undefined ? null : JSON.stringify(m.event),
  );
}
export function writeTurnDate(db: Database, t: Turn) {
  if (!t.local) return;
  const { day, zone, offset } = t.local;
  instant(t.date, day, zone, offset);
  db.runSync(
    'INSERT OR REPLACE INTO turn_dates(turn_id,day,zone,offset) VALUES (?,?,?,?)',
    t.id,
    day,
    zone,
    offset,
  );
}

export function revise(m: Memory, previous?: Memory): Memory {
  if (previous === m) return m;
  if (!previous) {
    // A short-lived undo reinserts the exact original including any
    // unknown creation date, revision-bound answer and manual override.
    if (m.revision !== undefined) return m;
    if (m.sample) return { ...m, revision: 1 };
    const created = m.created ?? stamp(m.date);
    const event = m.event === undefined ? interpretNote(m.text, created.day) : m.event;
    return { ...m, created, ...(event !== undefined ? { event } : {}), revision: 1 };
  }
  const changed =
    m.text !== previous.text ||
    !sameCategories(m, previous) ||
    m.sample !== previous.sample ||
    JSON.stringify(m.event) !== JSON.stringify(previous.event);
  if (!changed) return previous;
  const when =
    m.edited && m.edited !== previous.edited
      ? m.edited.at
      : m.date !== previous.date
        ? m.date
        : Date.now();
  const next: Memory = {
    ...m,
    date: previous.date,
    edited: stamp(when),
    revision: (previous.revision ?? 1) + 1,
  };
  if (previous.sample && !m.sample) {
    delete next.sample;
    next.date = when;
    next.created = stamp(when);
    delete next.edited;
  } else if (previous.created) next.created = previous.created;
  else delete next.created;
  if (m.text !== previous.text && !m.text.startsWith(previous.text + '\n'))
    delete next.confirmedFrom;
  if (m.text !== previous.text && next.event !== null && next.event?.basis !== 'manual') {
    const reference = next.event?.reference;
    const event = interpretNote(m.text, reference?.day ?? next.created?.day);
    if (event) next.event = reference ? { ...event, reference } : event;
    else delete next.event;
  }
  return next;
}
