import type { Library } from './memory.ts';
import { selectMemories, type Query } from './filters.ts';
export type SessionState = { active: string; scopes?: Record<string, Query> };

export function scopeOf(data: Library, id: string) {
  const scopes = data.session?.scopes;
  return scopes && Object.hasOwn(scopes, id) ? scopes[id] : undefined;
}
function selected(data: Library, active: string, scopes: Record<string, Query>): Library {
  const activeChats = new Set([...data.turns.map((t) => t.chat), active]);
  for (const key of Object.keys(scopes)) if (!activeChats.has(key)) delete scopes[key];
  return { ...data, session: { active, ...(Object.keys(scopes).length ? { scopes } : {}) } };
}
export function switchChat(data: Library, active: string) {
  if (data.session?.active === active) return data;
  return selected(data, active, { ...data.session?.scopes });
}
export function setScope(data: Library, active: string, scope: Query | undefined) {
  const scopes = { ...data.session?.scopes };
  if (scope) scopes[active] = scope;
  else delete scopes[active];
  return selected(data, active, scopes);
}
export function clearHistory(data: Library) {
  const next = { ...data, turns: [] };
  delete next.session;
  delete next.titles;
  delete next.organization;
  return next;
}

// Never clear a user's restriction when the last matching item is removed.
// Purge orphaned words from the stored selection and keep an explicit empty
// scope until the user chooses new filters or clears it.
export function reconcileScope(before: Library, next: Library): Library {
  const scopes = next.session?.scopes;
  if (!scopes || (next.memories === before.memories && next.turns === before.turns)) return next;
  const active = next.session!.active;
  const result = { ...scopes };
  let changed = false;
  for (const [chat, query] of Object.entries(scopes)) {
    if (chat !== active && !next.turns.some((t) => t.chat === chat)) {
      delete result[chat];
      changed = true;
      continue;
    }
    if (next.memories === before.memories || query.blocked) continue;
    const terms: Query[] = [];
    if (query.text) terms.push({ text: query.text });
    for (const key of ['people', 'places', 'tags'] as const)
      for (const term of query[key] ?? []) terms.push({ [key]: [term] });
    if (
      terms.some(
        (q) =>
          selectMemories(before.memories, q).length && !selectMemories(next.memories, q).length,
      )
    ) {
      result[chat] = { blocked: true };
      changed = true;
    }
  }
  return changed ? selected(next, active, result) : next;
}
