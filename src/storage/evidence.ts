import { sourceIds, type Memory, type Turn } from '../domain/memory.ts';
import type { Database } from './database.ts';

// Keep the revision seen by the query even after an edit. Older conversations
// with no such record keep their original links, without inventing a proof.
export const evidenceSchema = `
CREATE TABLE IF NOT EXISTS source_revisions(
 turn_id TEXT NOT NULL, memory_id TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>0),
 PRIMARY KEY(turn_id,memory_id),
 FOREIGN KEY(turn_id,memory_id) REFERENCES sources(turn_id,memory_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS event_details(
 memory_id TEXT PRIMARY KEY NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
 start INTEGER NOT NULL CHECK(start>0)
);`;

function validOffset(m: Memory, start: number) {
  return (
    !m.sample &&
    Number.isSafeInteger(start) &&
    start > 0 &&
    start < m.text.length &&
    m.text[start - 1] === '\n'
  );
}

export function writeDetails(db: Database, m: Memory) {
  if (m.confirmedFrom === undefined) {
    db.runSync('DELETE FROM event_details WHERE memory_id=?', m.id);
    return;
  }
  if (!validOffset(m, m.confirmedFrom)) throw Error('Invalid event detail');
  db.runSync(
    'INSERT OR REPLACE INTO event_details(memory_id,start) VALUES(?,?)',
    m.id,
    m.confirmedFrom,
  );
}

export function readEvidence(db: Database, turns: Turn[], memories: Memory[]) {
  const byId = new Map(memories.map((m) => [m.id, m]));
  for (const row of db.getAllSync<{ memory_id: string; start: number }>(
    'SELECT * FROM event_details',
  )) {
    const m = byId.get(row.memory_id);
    if (!m || !validOffset(m, row.start)) throw Error('Invalid event detail');
    m.confirmedFrom = row.start;
  }
  const index = new Map(turns.map((t) => [t.id, t]));
  const rows = db.getAllSync<{ turn_id: string; position: number; revision: number }>(
    'SELECT turn_id,position,revision FROM source_revisions JOIN sources USING(turn_id,memory_id) ORDER BY turn_id,position',
  );
  for (const row of rows) {
    const t = index.get(row.turn_id);
    if (
      !t ||
      !Number.isSafeInteger(row.revision) ||
      row.revision < 1 ||
      row.position !== (t.revisions?.length ?? 0)
    )
      throw Error('Invalid answer references');
    (t.revisions ??= []).push(row.revision);
  }
  for (const t of turns)
    if (t.revisions && t.revisions.length !== sourceIds(t).length)
      throw Error('Incomplete answer references');
}

export function writeEvidence(db: Database, t: Turn) {
  if (!t.revisions) return;
  const ids = sourceIds(t);
  if (!ids.length || ids.length !== t.revisions.length) throw Error('Invalid answer references');
  t.revisions.forEach((value, i) => {
    if (!Number.isSafeInteger(value) || value < 1) throw Error('Invalid answer revision');
    db.runSync(
      'INSERT INTO source_revisions(turn_id,memory_id,revision) VALUES(?,?,?)',
      t.id,
      ids[i]!,
      value,
    );
  });
}

// The value is model-written text with public stand-ins. It cannot be shown
// until the same validation and current-source checks run on the next read.
export const wordingSchema = `
CREATE TABLE IF NOT EXISTS wordings(
 turn_id TEXT NOT NULL PRIMARY KEY REFERENCES turns(id) ON DELETE CASCADE,
 version INTEGER NOT NULL CHECK(version=1),
 provider TEXT NOT NULL CHECK(provider IN ('system','downloaded')),
 body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 240)
);
CREATE TRIGGER IF NOT EXISTS clear_wordings AFTER UPDATE OF revision,text ON memories
 WHEN old.revision<>new.revision OR old.text<>new.text BEGIN
 DELETE FROM wordings WHERE turn_id IN (SELECT turn_id FROM sources WHERE memory_id=new.id);
END;`;

export function readWordings(db: Database, turns: Turn[]) {
  const byId = new Map(turns.map((t) => [t.id, t]));
  for (const { turn_id, ...value } of db.getAllSync<
    { turn_id: string } & NonNullable<Turn['wording']>
  >('SELECT turn_id,provider,body,version FROM wordings')) {
    const t = byId.get(turn_id);
    if (t && t.method !== 'edited' && !t.answer) t.wording = value;
  }
}

export function writeWording(db: Database, t: Turn, previous?: Turn) {
  if (t.wording) {
    const { provider, body, version } = t.wording;
    if (
      t.answer ||
      !t.question ||
      t.method === 'edited' ||
      (t.method !== 'social' && !t.revisions?.length)
    )
      throw Error('Invalid wording references');
    db.runSync(
      'INSERT OR REPLACE INTO wordings(turn_id,version,provider,body) VALUES (?,?,?,?)',
      t.id,
      version,
      provider,
      body,
    );
  } else if (previous?.wording) db.runSync('DELETE FROM wordings WHERE turn_id=?', t.id);
}
