import { message } from './intent.ts';
import { localClock, stamp, type Stamp, type LocalClock, type EventDate } from './dates.ts';
import { interpretNote } from './temporal.ts';
import { visits } from './visits.ts';
import { fact } from './facts.ts';
export type Category = 'Places' | 'People' | 'Things' | 'Notes';
export type Memory = {
  revision?: number;
  /** First character of details the user explicitly attached to this event. */
  confirmedFrom?: number;
  id: string;
  text: string;
  category: Category;
  additionalCategories?: Category[];
  /** Legacy sort timestamp. Never interpret this as evidence of an event. */
  date: number;
  created?: Stamp;
  edited?: Stamp;
  /** null explicitly clears a date. undefined means no interpretation. */
  event?: EventDate | null;
  sample?: boolean;
};
export type Answer = {
  provider: 'system' | 'downloaded';
  sourceId: string;
  revision: number;
  start: number;
  end: number;
};
export type Wording = { provider: 'system' | 'downloaded'; body: string; version: 1 };
export type Turn = {
  dialogue?: import('./dialogue.ts').Dialogue;
  /** Masked, validated wording. Render using current sources only. */
  wording?: Wording;
  local?: LocalClock;
  related?: string[];
  /** Revisions in the same order as sourceIds, captured at query time. */
  revisions?: number[];
  /** Matching sentence indexes per original, in source order. No copied text. */
  selection?: number[][];
  method?:
    | 'dialogue'
    | 'search'
    | 'keyword'
    | 'semantic'
    | 'context'
    | 'calendar'
    | 'recap'
    | 'filtered'
    | 'relationship'
    | 'edited'
    | 'updated'
    | 'social'
    | 'target'
    | 'ambiguous'
    | 'clarify';
  answer?: Answer;
  id: string;
  chat: string;
  question: string | null;
  source: string | null;
  date: number;
};
export type Preferences = {
  tourPending?: true;
  voice?: import('../voice/preferences.ts').VoicePreferences;
  download?: import('../ai/model-store.ts').DownloadChoice;
  compose?: import('./composer.ts').ComposeMode;
  lock?: boolean;
  model?: import('../ai/mode.ts').Mode;
  appearance?: 'auto' | 'dark' | 'light';
  animate?: boolean;
};
export type Library = {
  session?: import('./scope.ts').SessionState;
  memories: Memory[];
  turns: Turn[];
  titles?: Record<string, string>;
  organization?: Record<string, { pinned?: true; archived?: true }>;
  preferences?: Preferences;
};

export function starter(): Library {
  return {
    memories: [
      {
        id: 'parking',
        text: 'I parked on level 3, spot B18, beside the blue elevator.',
        category: 'Places',
        sample: true,
        date: 0,
      },
      {
        id: 'maya',
        text: 'Maya loves pink tulips and iced matcha. She prefers milk chocolate to dark.',
        category: 'People',
        sample: true,
        date: 0,
      },
      {
        id: 'keys',
        text: 'My spare keys are in the blue bowl on the entryway shelf.',
        category: 'Things',
        sample: true,
        date: 0,
      },
    ],
    turns: [],
  };
}
export const categories: Category[] = ['Places', 'People', 'Things', 'Notes'];
type Membership = Pick<Memory, 'category' | 'additionalCategories'>;
export function categoriesOf(note: Membership): Category[] {
  return [note.category, ...(note.additionalCategories ?? [])];
}
export function sameCategories(a: Membership, b: Membership) {
  return categoriesOf(a).join('|') === categoriesOf(b).join('|');
}
export function toggleCategory(selected: Category[], category: Category) {
  if (!selected.includes(category)) return [...selected, category];
  return selected.length === 1 ? selected : selected.filter((c) => c !== category);
}
export function withCategories<T extends Membership>(note: T, selected: Category[]): T {
  const [category, ...additionalCategories] = selected;
  if (
    !category ||
    new Set(selected).size !== selected.length ||
    selected.some((c) => !categories.includes(c))
  )
    throw Error('Choose at least one valid category');
  const result = { ...note, category };
  if (additionalCategories.length) result.additionalCategories = additionalCategories;
  else delete result.additionalCategories;
  return result;
}
export function saveCategorized(
  state: Library,
  text: string,
  chat: string,
  selected: Category[],
  date = Date.now(),
): Library {
  const next = submit(state, text, chat, 'save', date);
  if (next === state) return state;
  const note = withCategories(next.memories[0]!, selected);
  return { ...next, memories: [note, ...state.memories] };
}

export function classify(text: string): Category {
  const info = fact(text);
  if (info) return info.category;
  if (visits(text).length) return 'Places';
  if (/\b(park(ed|ing)?|garage|floor|street|hotel|address)\b/i.test(text)) return 'Places';
  if (
    /\b(likes?|loves?|birthday|friend|mom|dad|prefers?|lives|resides|nakatira|naninirahan)\b/i.test(
      text,
    )
  )
    return 'People';
  if (/\b(keys?|wallet|bag|headphones|charger|passport|bike|bicycle|laptop|umbrella)\b/i.test(text))
    return 'Things';
  return 'Notes';
}

const ignored = new Set(
  'a an the i how am my is me do did have and of for what can could you where does in to when that at are was were who it tell please about on find search remember recall put left save has like likes love loves favorite favourite'.split(
    ' ',
  ),
);
function terms(text: string) {
  return [
    ...new Set(
      text
        .normalize('NFKC')
        .toLowerCase()
        .replace(/['’]s\b/g, '')
        .match(/[\p{L}\p{N}]+/gu)
        ?.map((t) => {
          if (['parking', 'parked', 'car'].includes(t)) return 'park';
          if (t === 'bicycle') return 'bike';
          if (t === 'keys') return 'key';
          return t;
        })
        .filter((t) => !ignored.has(t)) ?? [],
    ),
  ];
}
export function intent(text: string) {
  const kind = message(text).kind;
  return kind === 'recap' ? 'ask' : kind;
}

// Keep answers extractive. The view dereferences an ID so edits replace stale answers.
export interface RecallEngine {
  lookup(question: string, memories: Memory[]): Memory | undefined;
}
export const preview: RecallEngine = {
  lookup(question, memories) {
    const query = terms(question);
    if (!query.length) return;
    const matches = memories
      .map((memory) => {
        const words = terms(memory.text);
        const hits = query.filter((term) => words.includes(term)).length;
        return { memory, hits };
      })
      .filter(({ hits }) => hits >= Math.ceil(query.length * 0.6))
      .sort((a, b) => b.hits - a.hits || b.memory.date - a.memory.date);
    return matches[0]?.memory;
  },
};

export function sourceIds(turn: Turn) {
  return turn.source === null ? [] : [turn.source, ...(turn.related ?? [])];
}
export function nextId(date: number, existing: { id: string }[]) {
  const id = String(date);
  let value = id,
    n = 0;
  while (existing.some((row) => row.id === value)) value = id + '-' + ++n;
  return value;
}
export function remove(state: Library, id: string): Library {
  return {
    ...state,
    memories: state.memories.filter((m) => m.id !== id),
    turns: state.turns.filter((t) => !sourceIds(t).includes(id)),
  };
}
export function submit(
  state: Library,
  text: string,
  chat: string,
  action: 'save' | 'ask',
  date = Date.now(),
  engine = preview,
): Library {
  const value = text.trim();
  if (!value) return state;
  const id = nextId(date, [...state.turns, ...state.memories]);
  const saving = action === 'save';
  const created = stamp(date);
  const event = saving ? interpretNote(value, created.day) : undefined;
  const memory = saving
    ? { id, text: value, date, created, ...(event ? { event } : {}), category: classify(value) }
    : engine.lookup(value, state.memories);
  return {
    ...state,
    memories: saving && memory ? [memory, ...state.memories] : state.memories,
    turns: [
      ...state.turns,
      {
        id,
        chat,
        question: saving ? null : value,
        source: memory?.id ?? null,
        date,
        local: localClock(date),
      },
    ],
  };
}

export function collection(memories: Memory[], query: string, filter: Category | 'All') {
  const needle = query.trim().toLowerCase();
  const personal: Memory[] = [],
    samples: Memory[] = [];
  for (const m of memories) {
    if (filter !== 'All' && !categoriesOf(m).includes(filter)) continue;
    if (needle && !m.text.toLowerCase().includes(needle)) continue;
    (m.sample ? samples : personal).push(m);
  }
  return [
    { title: 'Your memories', data: personal },
    { title: 'Sample memories', data: samples },
  ].filter((section) => section.data.length);
}
