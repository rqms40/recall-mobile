import { localClock, stamp } from './dates.ts';
import { additive, fact, identity, type Fact } from './facts.ts';
import {
  categoriesOf,
  sameCategories,
  withCategories,
  nextId,
  type Library,
  type Category,
  type Memory,
} from './memory.ts';

export type Suggestion = {
  kind: 'duplicate' | 'update';
  original: Memory;
  text: string;
  category: Category;
  chosen?: Category[];
  fact?: Fact;
  event?: Memory['event'];
};
export type Decision = 'decline' | 'separate' | 'replace';

function sameDetail(info: Fact, existing?: Fact) {
  if (!existing) return false;
  if (!additive(info)) return info.key === existing.key;
  return (
    additive(existing) &&
    identity(info.subject) === identity(existing.subject) &&
    identity(info.value) === identity(existing.value)
  );
}
export function suggest(
  memories: Memory[],
  input: string,
  category?: Category,
): Suggestion | undefined {
  const text = input.trim();
  if (!text) return;
  const normalized = identity(text);
  const info = fact(text);
  let candidate: Memory | undefined;
  for (const m of memories) {
    if (m.sample) continue;
    if (identity(m.text) === normalized)
      return { kind: 'duplicate', original: m, text, category: category ?? m.category, fact: info };
    if (info && sameDetail(info, fact(m.text)) && (!candidate || candidate.date < m.date))
      candidate = m;
  }
  if (candidate)
    return {
      kind: 'update',
      original: candidate,
      text,
      category: category ?? candidate.category,
      fact: info,
    };
}

export function correctionTarget(memories: Memory[], text: string, recent?: Memory) {
  const match = suggest(memories, text);
  if (match) return match.original;
  const info = fact(text);
  if (!info || !additive(info)) return recent;
  // A changed value does not identify which of several likes to replace.
  // Accept an explicit reference in this chat, or one unambiguous source.
  const candidates = memories.filter((m) => !m.sample && fact(m.text)?.key === info.key);
  return candidates.length === 1 ? candidates[0] : candidates.find((m) => m.id === recent?.id);
}

// All automatic suggestions are read-only until this function sees a specific
// decision. A changed or deleted source invalidates even an open review sheet.
export function applySuggestion(
  state: Library,
  plan: Suggestion,
  decision: Decision,
  chat?: string,
  date = Date.now(),
): Library {
  if (decision === 'decline' || (decision === 'replace' && plan.kind !== 'update')) return state;
  const old = plan.original;
  const current = state.memories.find((m) => m.id === old.id);
  if (
    !current ||
    current.sample ||
    current.text !== old.text ||
    !sameCategories(current, old) ||
    current.date !== old.date ||
    current.revision !== old.revision
  )
    return state;
  const fresh = nextId(date, [...state.memories, ...state.turns]);
  const id = decision === 'replace' ? old.id : fresh;
  const note = withCategories<Memory>(
    {
      ...(decision === 'replace' ? { ...old, edited: stamp(date) } : { created: stamp(date) }),
      ...(plan.event !== undefined ? { event: plan.event } : {}),
      id,
      text: plan.text,
      date: decision === 'replace' ? old.date : date,
      category: plan.category,
    },
    plan.chosen ??
      (decision === 'replace' || plan.category === old.category
        ? categoriesOf(old)
        : [plan.category]),
  );
  return {
    ...state,
    memories:
      decision === 'replace'
        ? state.memories.map((m) => (m.id === id ? note : m))
        : [note, ...state.memories],
    turns: chat
      ? [
          ...state.turns,
          {
            id: fresh,
            chat,
            question: null,
            source: id,
            date,
            local: localClock(date),
            ...(decision === 'replace' ? { method: 'updated' as const } : {}),
          },
        ]
      : state.turns,
  };
}
