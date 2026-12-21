import { sourceIds, type Turn } from '../domain/memory.ts';
import type { Database } from './database.ts';

// A chat filter is mutable. Keep only the matching sentence indexes with
// the original turn. The text and the participants stay in the memory.
export const selectionSchema = `
CREATE TABLE IF NOT EXISTS selection_evidence(
 turn_id TEXT PRIMARY KEY NOT NULL REFERENCES turns(id) ON DELETE CASCADE,
 positions TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS clear_selection AFTER UPDATE OF revision,text ON memories
 WHEN old.revision<>new.revision OR old.text<>new.text BEGIN
 DELETE FROM selection_evidence WHERE turn_id IN (SELECT turn_id FROM sources WHERE memory_id=new.id);
END;`;

function check(turn: Turn, value: unknown): asserts value is number[][] {
  if (
    turn.method !== 'filtered' ||
    !turn.source ||
    !Array.isArray(value) ||
    value.length !== sourceIds(turn).length ||
    value.length !== turn.revisions?.length ||
    !value.every(
      (group) =>
        Array.isArray(group) &&
        group.length > 0 &&
        group.every(
          (pos, i) => Number.isSafeInteger(pos) && pos >= 0 && (!i || pos > group[i - 1]),
        ),
    )
  )
    throw Error('Invalid filtered answer references');
}
export function readSelection(db: Database, turns: Turn[]) {
  const rows = db.getAllSync<{ turn_id: string; positions: string }>(
    'SELECT turn_id,positions FROM selection_evidence',
  );
  if (!rows.length) return;
  const byId = new Map(turns.map((t) => [t.id, t]));
  for (const row of rows) {
    const turn = byId.get(row.turn_id);
    if (!turn) throw Error('Unknown filtered answer');
    const positions: unknown = JSON.parse(row.positions);
    check(turn, positions);
    turn.selection = positions;
  }
}
export function writeSelection(db: Database, turn: Turn) {
  if (!turn.selection) {
    db.runSync('DELETE FROM selection_evidence WHERE turn_id=?', turn.id);
    return;
  }
  check(turn, turn.selection);
  db.runSync(
    'INSERT OR REPLACE INTO selection_evidence(turn_id,positions) VALUES(?,?)',
    turn.id,
    JSON.stringify(turn.selection),
  );
}
