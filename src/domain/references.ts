import type { Library, Turn } from './memory.ts';
import { conversations } from './history.ts';
import { identity } from './facts.ts';

export function recentTurn(turns: Turn[], chat: string) {
  // A social acknowledgement is not a topic change. An unanswered question
  // is, so never skip past it to retrieve someone else's detail.
  let seen = 0;
  for (let i = turns.length - 1; i >= 0 && seen < 12; i--) {
    const t = turns[i]!;
    if (t.chat !== chat) continue;
    seen++;
    if (t.method === 'social') continue;
    return t;
  }
}

export function recentNote(data: Library, chat: string) {
  const t = recentTurn(data.turns, chat);
  if (!t?.source || (t.related?.length && t.method !== 'relationship')) return;
  return data.memories.find((m) => m.id === t.source && !m.sample);
}

const older =
  /^(?:in|from|about) (?:(?:our|my|the) )?(?:(?:previous|last|earlier) (?:chat|conversation)|[“"‘']([^”"’']{1,80})[”"’'] (?:chat|conversation)|(?:chat|conversation) (?:called |named )?[“"‘']([^”"’']{1,80})[”"’']|(.{1,80}?) chat)[,:\s]+(.+)$/iu;
export function questionBody(text: string) {
  return older.exec(text)?.[4] ?? text;
}
export function previousChat(data: Library, text: string, current: string) {
  const match = older.exec(text);
  if (!match) return;
  const title = match[1] ?? match[2] ?? match[3];
  const chats = conversations(data).filter((c) => c.id !== current);
  const candidates = title
    ? chats.filter((c) => identity(c.title) === identity(title))
    : chats.sort((a, b) => b.date - a.date).slice(0, 1);
  return { id: candidates.length === 1 ? candidates[0]?.id : undefined, question: match[4]! };
}
