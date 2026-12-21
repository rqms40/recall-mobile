import { pruneTitles } from './history.ts';
import { remove, sourceIds, type Library } from './memory.ts';
import { reconcileScope } from './scope.ts';

// A single in-process inverse, never a recovery table. Restore only the
// deleted rows and metadata. The live unrelated records remain authoritative.
export function deleteMemory(before: Library, id: string) {
  const original = before.memories.find((m) => m.id === id);
  if (!original) return;
  const next = reconcileScope(before, pruneTitles(remove(before, id)));
  const removed = before.turns.filter((t) => sourceIds(t).includes(id));
  const dependencies = new Set(removed.flatMap(sourceIds));
  const undo = (latest: Library): Library => {
    // Changes to the affected chats, a second deletion, a process reload
    // or a reset invalidate the inverse. An unrelated note may have changed.
    const current = new Map(latest.memories.map((m) => [m.id, m]));
    if (
      latest.session !== next.session ||
      current.has(id) ||
      latest.turns.length !== next.turns.length ||
      (latest.turns !== next.turns &&
        (!latest.turns.length || !latest.turns.some((t, i) => t === next.turns[i]))) ||
      latest.turns.some((t, i) => t.id !== next.turns[i]?.id) ||
      next.memories.some(
        (m) => !current.has(m.id) || (dependencies.has(m.id) && current.get(m.id) !== m),
      )
    )
      return latest;
    const memories = [...latest.memories, original].sort((a, b) => b.date - a.date);
    const live = new Map(latest.turns.map((t) => [t.id, t]));
    const result: Library = {
      ...latest,
      memories,
      turns: before.turns.map((t) => live.get(t.id) ?? t),
    };
    if (before.session) result.session = before.session;
    for (const { chat } of removed) {
      if (next.turns.some((t) => t.chat === chat)) continue;
      const title = before.titles?.[chat],
        flags = before.organization?.[chat];
      if (title) result.titles = { ...result.titles, [chat]: title };
      if (flags) result.organization = { ...result.organization, [chat]: flags };
    }
    return result;
  };
  return { next, undo };
}
