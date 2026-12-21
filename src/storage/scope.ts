import { validRange } from '../domain/dates.ts';
import { categories } from '../domain/memory.ts';
import type { Query } from '../domain/filters.ts';
import type { SessionState } from '../domain/scope.ts';
import type { Database } from './database.ts';

// A scoped chat can be open before its first message. Do not manufacture
// placeholder turns for it, and never restore a damaged scope as unrestricted.
export const sessionSchema =
  'CREATE TABLE IF NOT EXISTS navigation (id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL);';
function valid(value: unknown): asserts value {
  if (!value) throw Error('Invalid conversation filters');
}
const isString = (v: unknown) => typeof v === 'string' && !!v.trim() && v.length <= 1500;
function check(q: Query) {
  valid(q && typeof q === 'object' && !Array.isArray(q));
  valid(
    Object.keys(q).every((k) =>
      [
        'text',
        'range',
        'axis',
        'sort',
        'status',
        'categories',
        'tags',
        'places',
        'people',
        'blocked',
      ].includes(k),
    ),
  );
  valid(q.text === undefined || (typeof q.text === 'string' && q.text.length <= 1500));
  valid(q.range === undefined || q.range === 'unknown' || (q.range && validRange(q.range)));
  valid(q.axis === undefined || ['saved', 'edited', 'happened'].includes(q.axis));
  valid(q.sort === undefined || ['newest', 'oldest', 'edited', 'relevance'].includes(q.sort));
  valid(q.status === undefined || ['personal', 'sample'].includes(q.status));
  valid(q.blocked === undefined || q.blocked === true);
  valid(
    q.categories === undefined ||
      (Array.isArray(q.categories) && q.categories.every((c) => categories.includes(c))),
  );
  for (const v of [q.people, q.places, q.tags])
    valid(v === undefined || (Array.isArray(v) && v.every(isString)));
}
function validate(state: SessionState) {
  valid(state && isString(state.active));
  if (state.scopes === undefined) return;
  valid(state.scopes && typeof state.scopes === 'object' && !Array.isArray(state.scopes));
  for (const [key, q] of Object.entries(state.scopes)) {
    valid(isString(key));
    check(q);
  }
}
export function readSession(db: Database) {
  const saved = db.getFirstSync<{ value: string }>('SELECT value FROM navigation WHERE id=1');
  if (!saved) return;
  const state: SessionState = JSON.parse(saved.value);
  validate(state);
  return state;
}
export function writeSession(db: Database, session?: SessionState) {
  if (!session) {
    db.execSync('DELETE FROM navigation');
    return;
  }
  validate(session);
  db.runSync('INSERT OR REPLACE INTO navigation(id,value) VALUES(1,?)', JSON.stringify(session));
}
