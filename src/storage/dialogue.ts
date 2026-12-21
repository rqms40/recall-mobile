import type { Turn } from '../domain/memory.ts';
import { reconcileDialogue, validRecord, type Dialogue } from '../domain/dialogue.ts';
import type { Database } from './database.ts';

export const dialogueSchema = `
CREATE TABLE IF NOT EXISTS dialogue(
 turn_id TEXT PRIMARY KEY NOT NULL REFERENCES turns(id) ON DELETE CASCADE,
 record TEXT NOT NULL
);`;

export function readDialogue(db: Database, turns: Turn[]) {
  const index = new Map(turns.map((t) => [t.id, t]));
  for (const { turn_id, record } of db.getAllSync<{ turn_id: string; record: string }>(
    'SELECT * FROM dialogue',
  )) {
    const t = index.get(turn_id);
    if (t?.method !== 'dialogue' || t.source || !t.question)
      throw Error('Invalid conversation link');
    // Revalidate approved text on upgrade in case the checks have tightened.
    const d = JSON.parse(record) as Dialogue;
    t.dialogue = validRecord(d) ? d : { state: 'expired' };
  }
  for (const t of turns)
    if (t.method === 'dialogue' && !t.dialogue) t.dialogue = { state: 'expired' };
  return reconcileDialogue(turns);
}

export function writeDialogue(db: Database, t: Turn, old?: Turn) {
  if (!t.dialogue) {
    if (old?.dialogue) db.runSync('DELETE FROM dialogue WHERE turn_id=?', t.id);
    if (t.method === 'dialogue') throw Error('Missing dialogue');
    return;
  }
  if (t.method !== 'dialogue' || t.source || !t.question || !validRecord(t.dialogue))
    throw Error('Invalid dialogue');
  db.runSync('INSERT OR REPLACE INTO dialogue VALUES (?,?)', t.id, JSON.stringify(t.dialogue));
}
