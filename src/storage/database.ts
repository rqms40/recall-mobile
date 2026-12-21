import { validVoice } from '../voice/preferences.ts';
import { reconcileDialogue } from '../domain/dialogue.ts';
import { dialogueSchema, readDialogue, writeDialogue } from './dialogue.ts';
import { organizationSchema, readOrganization, writeOrganization } from './organization.ts';
import { categorySchema, readCategories, writeCategories } from './categories.ts';
import {
  categories,
  sourceIds,
  type Answer,
  starter,
  type Library,
  type Memory,
  type Preferences,
  type Turn,
} from '../domain/memory.ts';

import {
  readWordings,
  writeWording,
  wordingSchema,
  readEvidence,
  writeEvidence,
  writeDetails,
  evidenceSchema,
} from './evidence.ts';
import { selectionSchema, readSelection, writeSelection } from './selection.ts';
import { readSession, sessionSchema, writeSession } from './scope.ts';
import { reconcileScope } from '../domain/scope.ts';
import { chatTitle, pruneTitles } from '../domain/history.ts';
import {
  dateSchema,
  recoverOrigins,
  readDates,
  revise,
  writeDates,
  writeTurnDate,
} from './dates.ts';
import { searchSchema } from '../search/index.ts';
export type Bind = string | number | null | Uint8Array;
export interface Database {
  execSync(sql: string): void;
  runSync(sql: string, ...args: Bind[]): unknown;
  getFirstSync<T>(sql: string, ...args: Bind[]): T | null;
  getAllSync<T>(sql: string, ...args: Bind[]): T[];
}
export const previewKey = 'recall.preview.v1';
export const schemaVersion = 11;

const answerSchema = `
ALTER TABLE turns ADD COLUMN method TEXT;
CREATE TABLE excerpts(
 turn_id TEXT PRIMARY KEY NOT NULL, memory_id TEXT NOT NULL, revision INTEGER NOT NULL,
 provider TEXT NOT NULL CHECK(provider IN ('system','downloaded')),
 start INTEGER NOT NULL CHECK(start>=0), end INTEGER NOT NULL CHECK(end>start),
 FOREIGN KEY(turn_id,memory_id) REFERENCES sources(turn_id,memory_id) ON DELETE CASCADE
);
CREATE TRIGGER invalidate_answers AFTER UPDATE OF text ON memories WHEN old.text<>new.text BEGIN
 DELETE FROM excerpts WHERE turn_id IN (SELECT turn_id FROM sources WHERE memory_id=new.id);
END;
`;

const schema = `
CREATE TABLE memories(
 id TEXT PRIMARY KEY NOT NULL, text TEXT NOT NULL, category TEXT NOT NULL,
 date INTEGER NOT NULL, sample INTEGER NOT NULL CHECK(sample IN (0,1)),
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0)
);
CREATE INDEX memories_by_date ON memories(date DESC);
CREATE INDEX memories_by_category ON memories(category,sample,date DESC);
CREATE TABLE chats(id TEXT PRIMARY KEY NOT NULL, title TEXT);
CREATE TABLE turns(
 id TEXT PRIMARY KEY NOT NULL, chat TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
 question TEXT, date INTEGER NOT NULL
);
CREATE INDEX turns_by_chat ON turns(chat,date);
CREATE TABLE sources(
 turn_id TEXT NOT NULL REFERENCES turns(id) ON DELETE CASCADE,
 memory_id TEXT NOT NULL REFERENCES memories(id) ON DELETE CASCADE, position INTEGER NOT NULL,
 PRIMARY KEY(turn_id,memory_id), UNIQUE(turn_id,position)
);
CREATE INDEX turns_by_memory ON sources(memory_id,turn_id);
CREATE TRIGGER delete_linked_turns BEFORE DELETE ON memories BEGIN
 DELETE FROM turns WHERE id IN (SELECT turn_id FROM sources WHERE memory_id=old.id);
END;
CREATE TRIGGER remove_empty_chat AFTER DELETE ON turns BEGIN
 DELETE FROM chats WHERE id=old.chat AND NOT EXISTS (SELECT 1 FROM turns WHERE chat=old.chat);
END;
CREATE TABLE preferences(key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
`;

function requireValid(ok: unknown): asserts ok {
  if (!ok) throw new Error('Invalid Recall data');
}
function identifier(s: unknown) {
  return typeof s === 'string' && s.trim().length > 0;
}
function date(n: number) {
  return Number.isSafeInteger(n) && n >= 0 && n <= 8640000000000000;
}
function validatePreferences(p: Preferences | undefined) {
  if (p === undefined) return;
  requireValid(p && typeof p === 'object' && !Array.isArray(p));
  requireValid(
    p.model === undefined || ['auto', 'system', 'search', 'downloaded'].includes(p.model),
  );
  requireValid(p.download === undefined || ['compact', 'multilingual'].includes(p.download));
  requireValid(p.compose === undefined || ['auto', 'ask', 'ai'].includes(p.compose));
  requireValid(p.voice === undefined || validVoice(p.voice));
  requireValid(p.tourPending === undefined || p.tourPending === true);
  requireValid(p.lock === undefined || typeof p.lock === 'boolean');
  requireValid(p.animate === undefined || typeof p.animate === 'boolean');
  requireValid(p.appearance === undefined || ['auto', 'light', 'dark'].includes(p.appearance));
}

export function decodePreview(raw: string): Library {
  const data = JSON.parse(raw) as Library;
  requireValid(Array.isArray(data?.memories) && Array.isArray(data.turns));
  const memories = new Set<string>(),
    turns = new Set<string>();
  for (const m of data.memories) {
    requireValid(
      identifier(m?.id) &&
        !memories.has(m.id) &&
        identifier(m.text) &&
        categories.includes(m.category) &&
        date(m.date) &&
        (m.sample === undefined || typeof m.sample === 'boolean'),
    );
    memories.add(m.id);
  }
  for (const t of data.turns) {
    requireValid(identifier(t?.id) && !turns.has(t.id) && identifier(t.chat) && date(t.date));
    requireValid(t.question === null ? t.source !== null : identifier(t.question));
    requireValid(t.source === null || memories.has(t.source));
    turns.add(t.id);
  }
  validatePreferences(data.preferences);
  return data;
}

export function transaction<T>(db: Database, work: () => T): T {
  db.execSync('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.execSync('COMMIT');
    return result;
  } catch (error) {
    db.execSync('ROLLBACK');
    throw error;
  }
}

// The source is only read on the first import. If cleanup is interrupted,
// the committed schema version prevents resurrecting a stale snapshot.
export function migrate(db: Database, readPreview: () => string | Library | null) {
  db.execSync('PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON; PRAGMA temp_store=MEMORY;');
  const version = db.getFirstSync<{ user_version: number }>('PRAGMA user_version')!.user_version;
  if (version === schemaVersion) return;
  requireValid(version >= 0 && version < schemaVersion);
  transaction(db, () => {
    if (version === 0) db.execSync(schema);
    if (version < 2) db.execSync(searchSchema);
    if (version < 3) db.execSync(answerSchema);
    if (version < 4) db.execSync(dateSchema);
    if (version < 5) db.execSync(sessionSchema);
    if (version < 6) db.execSync(evidenceSchema);
    if (version < 7) db.execSync(wordingSchema);
    if (version < 8) db.execSync(selectionSchema);
    if (version < 9) db.execSync(categorySchema);
    if (version < 10) db.execSync(organizationSchema);
    if (version < 11) db.execSync(dialogueSchema);
    if (version === 0) {
      const raw = readPreview();
      // Only brand-new installs get a pending tour. Never infer this from an empty library.
      const initial: Library =
        raw === null
          ? { ...starter(), preferences: { tourPending: true } }
          : typeof raw === 'string'
            ? decodePreview(raw)
            : raw;
      writeRows(db, { memories: [], turns: [] }, initial);
    }
    if (version < 4) db.execSync(recoverOrigins);
    requireValid(db.getAllSync('PRAGMA foreign_key_check').length === 0);
    // Prove the upgraded state is readable while rollback is still possible.
    readLibrary(db);
    db.execSync('PRAGMA user_version=' + schemaVersion);
  });
}

export function readLibrary(db: Database, version = schemaVersion): Library {
  const memories = db
    .getAllSync<Omit<Memory, 'sample'> & { sample: number }>(
      'SELECT * FROM memories ORDER BY date DESC,rowid DESC',
    )
    .map(({ sample, ...m }) => (sample ? { ...m, sample: true } : m));
  const sources = new Map<string, string[]>();
  for (const { turn_id, memory_id } of db.getAllSync<{ turn_id: string; memory_id: string }>(
    'SELECT * FROM sources ORDER BY turn_id,position',
  )) {
    const list = sources.get(turn_id) ?? [];
    list.push(memory_id);
    sources.set(turn_id, list);
  }
  const answers = new Map<string, Answer>();
  if (version >= 3)
    for (const { turn_id, ...a } of db.getAllSync<Answer & { turn_id: string }>(
      'SELECT turn_id,memory_id AS sourceId,revision,provider,start,end FROM excerpts',
    ))
      answers.set(turn_id, a);
  let turns = db
    .getAllSync<Turn>('SELECT * FROM turns ORDER BY date,rowid')
    .map(({ method, ...t }) => {
      const [source = null, ...related] = sources.get(t.id) ?? [];
      const answer = answers.get(t.id);
      return {
        ...t,
        source,
        ...(related.length ? { related } : {}),
        ...(method ? { method } : {}),
        ...(answer ? { answer } : {}),
      };
    });
  if (version >= 4) readDates(db, memories, turns);
  if (version >= 6) readEvidence(db, turns, memories);
  if (version >= 7) readWordings(db, turns);
  if (version >= 8) readSelection(db, turns);
  if (version >= 11) turns = readDialogue(db, turns);
  if (version >= 9) readCategories(db, memories);
  for (const m of memories)
    requireValid(
      identifier(m.id) && identifier(m.text) && date(m.date) && categories.includes(m.category),
    );
  for (const t of turns)
    requireValid(
      identifier(t.id) &&
        identifier(t.chat) &&
        date(t.date) &&
        (t.question === null ? t.source !== null : identifier(t.question)),
    );
  const organization = version >= 10 ? readOrganization(db, turns) : undefined;
  const session = version >= 5 ? readSession(db) : undefined;
  const settings = db.getAllSync<{ key: string; value: string }>('SELECT * FROM preferences');
  const preferences = Object.fromEntries(
    settings.map(({ key, value }) => [key, JSON.parse(value)]),
  );
  validatePreferences(preferences);
  const titles = db.getAllSync<{ id: string; title: string }>(
    'SELECT id,title FROM chats WHERE title IS NOT NULL',
  );
  return {
    memories,
    turns,
    ...(session ? { session } : {}),
    ...(organization ? { organization } : {}),
    ...(titles.length ? { titles: Object.fromEntries(titles.map((t) => [t.id, t.title])) } : {}),
    ...(settings.length ? { preferences } : {}),
  };
}

function indexById<T extends { id: string }>(rows: T[]) {
  const index = new Map(rows.map((row) => [row.id, row]));
  requireValid(index.size === rows.length);
  return index;
}
function writeRows(db: Database, before: Library, next: Library) {
  const oldMemories = indexById(before.memories),
    oldTurns = indexById(before.turns);
  const memories = indexById(next.memories),
    turns = indexById(next.turns);
  for (const t of before.turns)
    if (!turns.has(t.id)) db.runSync('DELETE FROM turns WHERE id=?', t.id);
  for (const m of before.memories)
    if (!memories.has(m.id)) db.runSync('DELETE FROM memories WHERE id=?', m.id);
  for (let i = next.memories.length - 1; i >= 0; i--) {
    const m = next.memories[i]!;
    if (oldMemories.get(m.id) === m) continue;
    db.runSync(
      `INSERT INTO memories(id,text,category,date,sample,revision) VALUES (?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET text=excluded.text,category=excluded.category,
      date=excluded.date,sample=excluded.sample,revision=excluded.revision`,
      m.id,
      m.text,
      m.category,
      m.date,
      m.sample ? 1 : 0,
      m.revision ?? 1,
    );
    writeCategories(db, m, oldMemories.get(m.id));
    writeDates(db, m);
    writeDetails(db, m);
  }
  for (const t of next.turns) {
    const ids = sourceIds(t);
    requireValid(ids.every((id) => memories.has(id)));
    if (oldTurns.get(t.id) === t) continue;
    db.runSync(
      'INSERT OR IGNORE INTO chats(id,title) VALUES (?,?)',
      t.chat,
      chatTitle(next, t.chat) ?? null,
    );
    db.runSync(
      `INSERT INTO turns(id,chat,question,date,method) VALUES (?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET question=excluded.question,date=excluded.date,chat=excluded.chat,method=excluded.method`,
      t.id,
      t.chat,
      t.question,
      t.date,
      t.method ?? null,
    );
    writeTurnDate(db, t);
    if (t.dialogue || oldTurns.get(t.id)?.dialogue) writeDialogue(db, t, oldTurns.get(t.id));
    if (oldTurns.has(t.id)) db.runSync('DELETE FROM sources WHERE turn_id=?', t.id);
    ids.forEach((id, i) => db.runSync('INSERT INTO sources VALUES (?,?,?)', t.id, id, i));
    writeEvidence(db, t);
    if (t.selection || oldTurns.get(t.id)?.selection) writeSelection(db, t);
    writeWording(db, t, oldTurns.get(t.id));
    if (t.answer) {
      const { sourceId, revision, provider, start, end } = t.answer;
      requireValid(memories.get(sourceId)?.revision === revision);
      db.runSync(
        'INSERT INTO excerpts VALUES (?,?,?,?,?,?)',
        t.id,
        sourceId,
        revision,
        provider,
        start,
        end,
      );
    }
  }
  if (next.titles !== before.titles || next.turns !== before.turns) {
    for (const [id, title] of Object.entries(next.titles ?? {})) {
      requireValid(identifier(title) && title.length <= 80);
      if (chatTitle(before, id) !== title)
        db.runSync('UPDATE chats SET title=? WHERE id=?', title, id);
    }
    for (const id of Object.keys(before.titles ?? {})) {
      if (!chatTitle(next, id)) db.runSync('UPDATE chats SET title=NULL WHERE id=?', id);
    }
  }
  writeOrganization(db, before, next);
  if (next.session !== before.session) writeSession(db, next.session);
  if (next.preferences !== before.preferences) {
    validatePreferences(next.preferences);
    db.execSync('DELETE FROM preferences');
    for (const [key, value] of Object.entries(next.preferences ?? {}))
      db.runSync('INSERT INTO preferences VALUES (?,?)', key, JSON.stringify(value));
  }
}

export function persist(db: Database, before: Library, changes: Library): Library {
  changes = reconcileScope(before, pruneTitles(changes));
  const old = indexById(before.memories);
  let next =
    changes.memories === before.memories
      ? changes
      : {
          ...changes,
          memories: changes.memories.map((m) => revise(m, old.get(m.id))),
        };
  if (next.memories !== before.memories) {
    const current = indexById(next.memories);
    const turns = next.turns.map((t) => {
      if (
        !t.question ||
        !sourceIds(t).some(
          (id) => old.has(id) && old.get(id)?.revision !== current.get(id)?.revision,
        )
      )
        return t;
      const copy: Turn = { ...t, method: 'edited' };
      delete copy.answer;
      delete copy.wording;
      delete copy.selection;
      return copy;
    });
    if (turns.some((t, i) => t !== next.turns[i])) next.turns = turns;
  }
  const turns = reconcileDialogue(next.turns, before.turns);
  if (turns !== next.turns) next = { ...next, turns };
  transaction(db, () => writeRows(db, before, next));
  return next;
}
