import { categories, categoriesOf, type Category, type Memory } from '../domain/memory.ts';
import type { Database } from './database.ts';

// memories.category stays the first (required) category. The upgrade adds
// only optional memberships. Old notes need no rewrite or revision bump.
export const categorySchema = `
CREATE TABLE IF NOT EXISTS memory_categories(
 memory_id TEXT NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
 category TEXT NOT NULL CHECK(category IN ('People','Places','Things','Notes')),
 position INTEGER NOT NULL CHECK(position BETWEEN 1 AND 3),
 PRIMARY KEY(memory_id,category), UNIQUE(memory_id,position)
);
CREATE INDEX IF NOT EXISTS by_extra_category ON memory_categories(category,memory_id);`;

export function readCategories(db: Database, memories: Memory[]) {
  const byId = new Map(memories.map((m) => [m.id, m]));
  for (const row of db.getAllSync<{ memory_id: string; category: Category; position: number }>(
    'SELECT * FROM memory_categories ORDER BY memory_id,position',
  )) {
    const note = byId.get(row.memory_id);
    if (
      !note ||
      !categories.includes(row.category) ||
      categoriesOf(note).includes(row.category) ||
      row.position !== categoriesOf(note).length
    )
      throw Error('Invalid memory categories');
    (note.additionalCategories ??= []).push(row.category);
  }
}
export function writeCategories(db: Database, memory: Memory, previous?: Memory) {
  const selected = categoriesOf(memory);
  if (selected.some((c) => !categories.includes(c)) || new Set(selected).size !== selected.length)
    throw Error('Invalid memory categories');
  if (previous?.additionalCategories?.length)
    db.runSync('DELETE FROM memory_categories WHERE memory_id=?', memory.id);
  memory.additionalCategories?.forEach((c, i) =>
    db.runSync(
      'INSERT INTO memory_categories(memory_id,category,position) VALUES(?,?,?)',
      memory.id,
      c,
      i + 1,
    ),
  );
}
