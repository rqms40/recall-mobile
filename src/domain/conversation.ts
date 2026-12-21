import { identity } from './facts.ts';
import { localClock, localDay, manualDate, stamp, type EventDate } from './dates.ts';
import { selectMemories } from './filters.ts';
import { message } from './intent.ts';
import {
  sameCategories,
  nextId,
  remove,
  submit,
  type Library,
  type Memory,
  type Turn,
} from './memory.ts';
import { recentNote } from './references.ts';
import { applySuggestion, correctionTarget, suggest, type Suggestion } from './review.ts';
import { scopeOf, switchChat } from './scope.ts';
import { readDate, interpretNote } from './temporal.ts';
import type { Retrieval } from '../search/index.ts';

export type Proposal = {
  kind: 'proposal';
  action: 'append' | 'replace' | 'remove' | 'date';
  chat: string;
  original: Memory;
  text: string;
  event?: EventDate;
  lastTurn?: string;
  scope?: string;
};
type ChatOnly = {
  kind: 'chat';
  chat: string;
  date: number;
  text: string;
  method: 'social' | 'clarify' | 'target' | 'ambiguous';
};
export type Plan =
  | ChatOnly
  | Proposal
  | { kind: 'review'; review: Suggestion }
  | { kind: 'save' | 'ask'; text: string };

function selectedNotes(state: Library, chat: string) {
  const scope = scopeOf(state, chat);
  if (scope?.status === 'sample') return [];
  return selectMemories(state.memories, { ...scope, status: 'personal' });
}
const contextual =
  /^(?:(?:that|the|this|my|it|last|previous|latest|itong|yung|ang|iyon|iyan|ito|tala|na|saved|memory|note|entry)\s*)+[.!?]*$/iu;
const everything = /\b(?:all|every(?:thing)?|memories|notes|history|lahat|mga)\b/iu;
function cleanTarget(text: string) {
  return text
    .replace(
      /\b(?:note|memory|entry|about|concerning|from|the|my|that|please|ang|yung|tala|ko)\b/giu,
      ' ',
    )
    .replace(/\s+/gu, ' ')
    .trim();
}
function findOne(
  topic: string,
  eligible: Memory[],
  search: Pick<Retrieval, 'find'>,
  recent?: Memory,
) {
  if (!topic || everything.test(topic)) return;
  if (contextual.test(topic)) return recent;
  const subject = cleanTarget(topic);
  if (!subject) return;
  const hits = search.find(subject, eligible, 2);
  if (hits.length !== 1 || hits[0]?.method !== 'keyword') return;
  return eligible.find((m) => m.id === hits[0]?.id);
}

export function loadMessage(
  state: Library,
  input: string,
  chat: string,
  search: Pick<Retrieval, 'find'>,
  date = Date.now(),
): Plan {
  const originalText = input.trim();
  const { text, kind, explicit: saveCommand } = message(originalText);
  const reply = (method: ChatOnly['method']): ChatOnly => ({
    kind: 'chat',
    text: originalText,
    chat,
    date,
    method,
  });
  if (kind === 'social' || kind === 'clarify') return reply(kind);
  if (kind === 'ask' || kind === 'recap') return { kind: 'ask', text };
  const eligible = selectedNotes(state, chat);
  const recent = recentNote({ ...state, memories: eligible }, chat);
  const continuation =
    !saveCommand &&
    kind === 'save' &&
    recent &&
    /\b(?:shopping|shopped|namili|nag-?shopping|market|palengke|mall)\b/iu.test(recent.text) &&
    /^(?:(?:i|we) (?:bought|purchased|got|picked up)|bumili (?:ako|kami|tayo))\b/iu.test(text) &&
    readDate(text, localDay(date)).kind === 'none';
  if (kind === 'save' && !continuation) {
    const review = suggest(eligible, text);
    return review ? { kind: 'review', review } : { kind: 'save', text };
  }
  const make = (
    action: Proposal['action'],
    original: Memory,
    change: string,
    event?: EventDate,
  ): Proposal => ({
    kind: 'proposal',
    action,
    chat,
    original,
    text: change,
    event,
    lastTurn: state.turns.findLast((t) => t.chat === chat)?.id,
    scope: JSON.stringify(scopeOf(state, chat)),
  });
  if (kind === 'remove') {
    const target = findOne(text, eligible, search, recent);
    return target ? make('remove', target, '') : reply('target');
  }
  if (kind === 'followup' || continuation) {
    const detail = text.replace(/^add (?:that|this)[: ,]+/iu, '').trim();
    if (!recent || !detail) return reply('target');
    if (recent.text.length + detail.length >= 1500) return reply('clarify');
    return make('append', recent, detail);
  }
  const dateChange = readDate(text, localDay(date));
  if (dateChange.kind === 'ambiguous') return reply('ambiguous');
  if (
    dateChange.kind === 'date' &&
    /^(?:(?:the |that )?(?:it|that|this|date|visit|event|day|petsa|iyon) )?(?:(?:was|is|to|should be|happened|actually|noong|nung|pala) ?)*[.!?]*$/iu.test(
      dateChange.rest,
    )
  ) {
    if (!recent) return reply('target');
    return make('date', recent, '', manualDate(dateChange.event.start, dateChange.event.end));
  }
  const replacement = /^(.+?)(?:\s+(?:to say|to|with)|\s*:)\s+(.+)$/iu.exec(text);
  const explicit =
    /^(?:(?:please|can you|could you)\s+)?(?:update|change|edit|correct|fix|palitan|itama|baguhin)\b/iu.test(
      originalText,
    );
  const body = (explicit && replacement ? replacement[2] : text)?.trim();
  if (!body || body.length < 3 || everything.test(body) || contextual.test(body))
    return reply('target');
  const candidate =
    explicit && replacement
      ? findOne(replacement[1]!, eligible, search, recent)
      : correctionTarget(eligible, body, recent);
  if (!candidate || (explicit && !replacement && message(body).kind !== 'save'))
    return reply('target');
  const event = interpretNote(body, localDay(date));
  return make('replace', candidate, body, event ? { ...event, reference: stamp(date) } : undefined);
}

export function chatExchange(state: Library, plan: ChatOnly): Library {
  const { date, chat, text, method } = plan;
  const t: Turn = {
    id: nextId(date, [...state.memories, ...state.turns]),
    chat,
    question: text,
    source: null,
    date,
    local: localClock(date),
    method,
  };
  return switchChat({ ...state, turns: [...state.turns, t] }, chat);
}

export function decide(input: string): {
  choice: 'confirm' | 'decline' | 'separate' | 'unclear';
  extra?: string;
} {
  if (input.trim().endsWith('?')) return { choice: 'unclear' };
  const text = input.trim().replace(/[.!]+$/gu, '');
  if (
    /^(?:no|nope|not now|no thanks|cancel|never mind|nevermind|decline|keep (?:it|the original)|hindi|huwag|wag|ayaw ko|hindi na|hindi na lang)$/iu.test(
      text,
    )
  )
    return { choice: 'decline' };
  if (
    /^(?:save (?:it )?separately|keep both|separate|keep (?:it )?separate|hiwalay|ibukod)$/iu.test(
      text,
    )
  )
    return { choice: 'separate' };
  const yes =
    /^(?:yes|yep|yeah|sure|please do|go ahead|confirm|oo|opo|sige|add to memory|update memory|delete memory|set date)(?:[, ]+please)?(?:[,\s.!]+(?:and|also|at|tapos)\s+(.+))?$/iu.exec(
      text,
    );
  if (!yes) return { choice: 'unclear' };
  if (!yes[1]) return { choice: 'confirm' };
  const extra = yes[1].trim() + (input.trim().match(/[.!]+$/u)?.[0] ?? '');
  const part = message(extra);
  if (
    !['save', 'followup'].includes(part.kind) ||
    part.explicit ||
    /[\n?]|\b(?:erase|forget|delete|remove|edit|update|save|change|burahin|kalimutan)\b/iu.test(
      extra,
    )
  )
    return { choice: 'unclear' };
  return { choice: 'confirm', extra: extra[0]!.toUpperCase() + extra.slice(1) };
}

export function proposalText(plan: Proposal, extra?: string) {
  return plan.action === 'date'
    ? plan.original.text
    : plan.action === 'append'
      ? [plan.original.text, plan.text, extra].filter(Boolean).join('\n')
      : plan.text;
}

// The draft and decision live only in this chat's UI. Recheck every piece
// of context, including the latest revision and filters, at the point of use.
export function commitProposal(
  state: Library,
  plan: Proposal,
  answer: string,
  at = Date.now(),
): Library {
  const required = {
    remove: 'delete memory',
    date: 'set date',
    replace: 'update memory',
    append: 'add to memory',
  }[plan.action];
  const label = answer
    .trim()
    .toLowerCase()
    .replace(/(?:[, ]+please)?[.!]*$/u, '');
  if (/^(delete memory|update memory|add to memory|set date)\b/u.test(label) && label !== required)
    return state;
  const { choice, extra } = decide(answer);
  if (choice === 'decline' || choice === 'unclear' || (extra && plan.action !== 'append'))
    return state;
  if (state.session?.active && state.session.active !== plan.chat) return state;
  if (
    plan.lastTurn !== state.turns.findLast((t) => t.chat === plan.chat)?.id ||
    plan.scope !== JSON.stringify(scopeOf(state, plan.chat))
  )
    return state;
  const current = selectedNotes(state, plan.chat).find((m) => m.id === plan.original.id);
  if (
    !current ||
    current.revision !== plan.original.revision ||
    current.text !== plan.original.text ||
    !sameCategories(current, plan.original)
  )
    return state;
  if (choice === 'separate') {
    if (!plan.text || (plan.action !== 'append' && plan.action !== 'replace')) return state;
    return switchChat(submit(state, plan.text, plan.chat, 'save', at), plan.chat);
  }
  if (plan.action === 'remove') return remove(state, current.id);
  const text = proposalText(plan, extra);
  if (!text || text.length > 1500 || (identity(text) === identity(current.text) && !plan.event))
    return state;
  const next = applySuggestion(
    state,
    {
      kind: 'update',
      original: current,
      text,
      category: current.category,
      event: plan.event,
    },
    'replace',
    plan.chat,
    at,
  );
  if (next === state) return state;
  const replacement = next.memories.find((m) => m.id === current.id)!;
  if (
    plan.action === 'append' &&
    current.event &&
    readDate(text.slice(current.text.length), current.created?.day).kind === 'none'
  )
    replacement.confirmedFrom = current.confirmedFrom ?? current.text.length + 1;
  if (plan.action === 'replace') delete replacement.confirmedFrom;
  return switchChat(next, plan.chat);
}
