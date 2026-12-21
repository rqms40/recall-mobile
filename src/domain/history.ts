import { reconcileDialogue } from './dialogue.ts';
import { switchChat } from './scope.ts';
import { nextId, sourceIds, type Library, type Turn } from './memory.ts';

export type HistoryTarget = { chat: string; turn?: string } | { chats: readonly string[] };
export type ChatEntry = {
  id: string;
  title: string;
  custom?: string;
  preview?: string;
  pinned?: true;
  archived?: true;
  count: number;
  date: number;
};

export function chatTitle(data: Library, id: string) {
  return data.titles && Object.hasOwn(data.titles, id) ? data.titles[id] : undefined;
}

// Never cache the first note as a title. It must reflect the live source,
// including after an edit, sample removal or a cascade.
export function conversations(data: Library, query = '', area: 'active' | 'archived' = 'active') {
  const text = new Map(data.memories.map((m) => [m.id, m.text]));
  const entries = new Map<string, ChatEntry>();
  const needle = query.trim().toLowerCase();
  const hits = new Set<string>();
  const matches = (value?: string | null) => value?.toLowerCase().includes(needle);
  for (const t of data.turns) {
    const flags =
      data.organization && Object.hasOwn(data.organization, t.chat)
        ? data.organization[t.chat]
        : undefined;
    if (!!flags?.archived !== (area === 'archived')) continue;
    const entry = entries.get(t.chat);
    if (!entry) {
      const custom = chatTitle(data, t.chat);
      entries.set(t.chat, {
        id: t.chat,
        ...flags,
        title: custom ?? t.question ?? (t.source && text.get(t.source)) ?? 'Chat',
        custom,
        count: 1,
        date: t.date,
      });
      if (needle && matches(custom)) hits.add(t.chat);
    } else {
      entry.count++;
      entry.date = t.date;
      const latest = t.question ?? (t.source ? text.get(t.source) : undefined);
      entry.preview = latest !== entry.title ? latest : undefined;
    }
    if (
      needle &&
      !hits.has(t.chat) &&
      (matches(t.question) ||
        (t.dialogue?.state === 'complete' && matches(t.dialogue.body)) ||
        sourceIds(t).some((id) => matches(text.get(id))))
    )
      hits.add(t.chat);
  }
  return [...entries.values()]
    .filter((c) => !needle || hits.has(c.id))
    .reverse()
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.date - a.date);
}

export function rename(data: Library, chat: string, name: string): Library {
  const title = name.trim().replace(/\s+/g, ' ');
  if (
    !title ||
    title.length > 80 ||
    !data.turns.some((t) => t.chat === chat) ||
    chatTitle(data, chat) === title
  )
    return data;
  return { ...data, titles: { ...data.titles, [chat]: title } };
}

export type ChatAction = 'archive' | 'unarchive' | 'pin' | 'unpin';
export function organize(
  data: Library,
  chat: string,
  action: ChatAction,
  now = Date.now(),
): Library {
  if (!data.turns.some((t) => t.chat === chat)) return data;
  const organization = { ...data.organization };
  const flags = { ...(Object.hasOwn(organization, chat) ? organization[chat] : {}) };
  if (action === 'pin') flags.pinned = true;
  if (action === 'unpin') delete flags.pinned;
  if (action === 'archive') flags.archived = true;
  if (action === 'unarchive') delete flags.archived;
  delete organization[chat];
  const result = { ...data };
  if (flags.pinned || flags.archived) result.organization = { ...organization, [chat]: flags };
  else if (Object.keys(organization).length) result.organization = organization;
  else delete result.organization;
  if (action === 'archive' && (data.session?.active ?? data.turns.at(-1)?.chat) === chat) {
    return switchChat(
      result,
      nextId(
        now,
        data.turns.map((t) => ({ id: t.chat })),
      ),
    );
  }
  return result;
}

export function organizeGroup(
  data: Library,
  ids: readonly string[],
  archive: boolean,
  now = Date.now(),
): Library {
  const selected = new Set(ids);
  const known = new Set(data.turns.map((t) => t.chat));
  if (
    !ids.length ||
    selected.size !== ids.length ||
    ids.some((id) => !known.has(id) || !!data.organization?.[id]?.archived === archive)
  )
    return data;
  const organization = new Map(Object.entries(data.organization ?? {}));
  for (const id of ids) {
    const flags = { ...organization.get(id) };
    if (archive) flags.archived = true;
    else delete flags.archived;
    if (flags.pinned || flags.archived) organization.set(id, flags);
    else organization.delete(id);
  }
  const result = { ...data };
  if (organization.size) result.organization = Object.fromEntries(organization);
  else delete result.organization;
  const active = data.session?.active ?? data.turns.at(-1)?.chat;
  return archive && active && selected.has(active)
    ? switchChat(
        result,
        nextId(
          now,
          [...known].map((id) => ({ id })),
        ),
      )
    : result;
}

export function pruneTitles(data: Library): Library {
  if (!data.titles && !data.organization) return data;
  const ids = new Set(data.turns.map((t) => t.chat));
  function prune<T>(items: Record<string, T> | undefined) {
    if (!items) return;
    const entries = Object.entries(items);
    const current = entries.filter(([id]) => ids.has(id));
    if (current.length)
      return current.length === entries.length ? items : Object.fromEntries(current);
  }
  const titles = prune(data.titles),
    organization = prune(data.organization);
  if (titles === data.titles && organization === data.organization) return data;
  const copy = { ...data };
  if (titles) copy.titles = titles;
  else delete copy.titles;
  if (organization) copy.organization = organization;
  else delete copy.organization;
  return copy;
}

export function removeHistory(data: Library, target: HistoryTarget) {
  const chats = new Set('chats' in target ? target.chats : [target.chat]);
  if ('chats' in target) {
    // Reject a stale selection as a unit. Never silently delete just a subset.
    const present = new Set(data.turns.map((t) => t.chat));
    if (
      !chats.size ||
      chats.size !== target.chats.length ||
      target.chats.some((id) => !present.has(id))
    )
      return;
  }
  const turn = 'chat' in target ? target.turn : undefined;
  const drop = (t: Turn) => chats.has(t.chat) && (turn === undefined || t.id === turn);
  const remaining = reconcileDialogue(
    data.turns.filter((t) => !drop(t)),
    data.turns,
  );
  if (remaining.length === data.turns.length) return;
  const next = pruneTitles({ ...data, turns: remaining });
  if (data.session?.scopes && !remaining.some((t) => chats.has(t.chat))) {
    const { active } = data.session;
    const scopes = { ...data.session.scopes };
    for (const id of chats) delete scopes[id];
    next.session = { active, ...(Object.keys(scopes).length ? { scopes } : {}) };
  }
  // The UI holds this inverse in memory only until dismissal, blur or timeout.
  // Never rewind newer actions, restore a cleared chat or revive a deleted link.
  const undo = (latest: Library) => {
    if (
      latest.turns !== remaining ||
      latest.memories !== data.memories ||
      latest.titles !== next.titles ||
      latest.organization !== next.organization ||
      latest.session !== next.session
    )
      return latest;
    const restored = { ...latest, turns: data.turns };
    if (data.titles) restored.titles = data.titles;
    if (data.organization) restored.organization = data.organization;
    if (data.session) restored.session = data.session;
    return restored;
  };
  return { next, undo };
}
