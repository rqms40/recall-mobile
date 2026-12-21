import { safetyNotice, type SafetyNotice } from '../ai/chat-safety.ts';
import { safeChat, checkedChat } from '../ai/dialogue-filter.ts';
import type { ModelKind } from '../ai/provider.ts';
import type { Turn } from './memory.ts';

// 'stopped' is also the durable state of an in-flight reply. A cold start
// offers Retry. No prompt, hidden draft or unapproved stream is persisted.
export type Dialogue =
  | {
      state: 'complete';
      reference?: string;
      provider: ModelKind;
      body: string;
      context: string[];
      omitted?: true;
    }
  | { state: 'local'; notice: 'privacy' | 'person' | 'missing' | SafetyNotice }
  | { state: 'quote'; context: [string] }
  | {
      state: 'failed';
      reason: 'unsafe' | 'timeout' | 'unavailable' | 'length' | 'memory' | 'truncated';
    }
  | { state: 'expired' | 'stopped' };

export function validRecord(d: Dialogue) {
  if (!d || typeof d !== 'object') return false;
  if (d.state === 'complete')
    return (
      (d.provider === 'system' || d.provider === 'downloaded') &&
      !!d.body &&
      (d.reference
        ? typeof d.reference === 'string' &&
          typeof d.body === 'string' &&
          d.body.length <= 2400 &&
          !safetyNotice(d.body) &&
          Array.isArray(d.context) &&
          d.context.at(-1) === d.reference
        : safeChat(d.body) === d.body) &&
      Array.isArray(d.context) &&
      d.context.length <= 6 &&
      d.context.every((id) => typeof id === 'string') &&
      new Set(d.context).size === d.context.length
    );
  if (d.state === 'quote')
    return Array.isArray(d.context) && d.context.length === 1 && typeof d.context[0] === 'string';
  if (d.state === 'local')
    return ['privacy', 'person', 'missing', 'safety', 'support'].includes(d.notice);
  if (d.state === 'failed')
    return ['unsafe', 'timeout', 'unavailable', 'length', 'memory', 'truncated'].includes(d.reason);
  return d.state === 'stopped' || d.state === 'expired';
}

export function usableTurn(turn: Turn | undefined): turn is Turn & {
  question: string;
  dialogue: Extract<Dialogue, { state: 'complete' | 'failed' }>;
} {
  return (
    !!turn &&
    turn.method === 'dialogue' &&
    !!turn.question &&
    turn.source === null &&
    !turn.related?.length &&
    (turn.dialogue?.state === 'complete' || turn.dialogue?.state === 'failed') &&
    !safetyNotice(turn.question) &&
    (turn.dialogue.state !== 'complete' || validRecord(turn.dialogue))
  );
}

// Context stores turn IDs, never a copy of history. Removing an input
// also invalidates later answers that used its reply, in one forward pass.
export function reconcileDialogue(turns: Turn[], before?: Turn[]) {
  if (turns === before || !turns.some((t) => !!t.dialogue)) return turns;
  const prior = new Map(before?.map((t) => [t.id, t]));
  const seen = new Map<string, Turn>();
  let changed = false;
  const next = turns.map((turn) => {
    const d = turn.dialogue;
    if (!d) return turn;
    const old = prior.get(turn.id);
    // Preserve the user's words, but never leave an old blocked request
    // attached to a stale reply or to a Retry that cannot be carried out.
    if (turn.question && (old?.dialogue !== d || old.question !== turn.question)) {
      const notice = safetyNotice(turn.question);
      if (notice && (d.state !== 'local' || d.notice !== notice)) {
        changed = true;
        return { ...turn, dialogue: { state: 'local', notice } as const };
      }
    }
    const original = d.state === 'complete' && d.reference ? seen.get(d.reference) : undefined;
    if (
      (d.state === 'complete' &&
        d.reference &&
        (!usableTurn(original) ||
          original.chat !== turn.chat ||
          checkedChat(d.body, original)?.reference !== d.reference)) ||
      (old && old.question !== turn.question) ||
      ('context' in d &&
        d.context.some((id) => {
          const input = seen.get(id);
          const prev = prior.get(id);
          return (
            !usableTurn(input) ||
            input.chat !== turn.chat ||
            (old?.dialogue === d &&
              prev &&
              (prev.question !== input.question || prev.dialogue !== input.dialogue))
          );
        }))
    ) {
      changed = true;
      return { ...turn, dialogue: { state: 'expired' } as const };
    }
    seen.set(turn.id, turn);
    return turn;
  });
  return changed ? next : turns;
}
