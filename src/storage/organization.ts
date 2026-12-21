import type { Library, Turn } from '../domain/memory.ts';
import type { Database } from './database.ts';

export const organizationSchema = `
CREATE TABLE IF NOT EXISTS chat_flags(
 chat TEXT PRIMARY KEY NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
 pinned INTEGER NOT NULL CHECK(pinned IN (0,1)),
 archived INTEGER NOT NULL CHECK(archived IN (0,1)),
 CHECK(pinned OR archived)
);`;

export function readOrganization(db: Database, turns: Turn[]) {
  const known = new Set(turns.map((t) => t.chat));
  const entries = db
    .getAllSync<{ chat: string; pinned: number; archived: number }>('SELECT * FROM chat_flags')
    .map(({ chat, pinned, archived }) => {
      if (
        !known.has(chat) ||
        !(pinned || archived) ||
        ![0, 1].includes(pinned) ||
        ![0, 1].includes(archived)
      )
        throw Error('Invalid chat flags');
      return [
        chat,
        {
          ...(pinned ? { pinned: true as const } : {}),
          ...(archived ? { archived: true as const } : {}),
        },
      ] as const;
    });
  return entries.length ? Object.fromEntries(entries) : undefined;
}
export function writeOrganization(db: Database, before: Library, next: Library) {
  if (before.organization === next.organization) return;
  for (const chat of Object.keys(before.organization ?? {}))
    if (!next.organization || !Object.hasOwn(next.organization, chat))
      db.runSync('DELETE FROM chat_flags WHERE chat=?', chat);
  for (const [id, flags] of Object.entries(next.organization ?? {})) {
    if (flags === before.organization?.[id]) continue;
    db.runSync(
      'INSERT OR REPLACE INTO chat_flags VALUES(?,?,?)',
      id,
      flags.pinned ? 1 : 0,
      flags.archived ? 1 : 0,
    );
  }
}
