import type { Library, Turn, Wording } from '../domain/memory.ts';
import { response, type Response } from './answers.ts';
import { stillCurrent, type Evidence } from './rag.ts';
import { phrasing } from './phrasing.ts';
import { bounded, type Generation, type Provider } from './provider.ts';

function frame(context: Evidence, history: Turn[], computed?: Response) {
  const { turn, notes } = context;
  if (
    !turn.question ||
    turn.question.length > 500 ||
    turn.method === 'edited' ||
    notes.some((n) => n.sample)
  )
    return;
  if (turn.method === 'social') {
    if (turn.source || notes.length || turn.related?.length) return;
    return phrasing(turn, { status: 'chat', claims: [] });
  }
  if (
    !notes.length ||
    !['context', 'keyword', 'semantic', 'relationship', 'calendar', 'filtered'].includes(
      turn.method ?? '',
    )
  )
    return;
  return phrasing(turn, computed ?? response(turn, notes, history));
}

export function prepareReply(context: Evidence, history: Turn[]): Generation | undefined {
  const plan = frame(context, history);
  if (!plan) return;
  const request: Generation = {
    task: 'reply',
    id: context.turn.id,
    locale: plan.locale,
    prompt: plan.prompt,
    maxTokens: 64,
  };
  try {
    bounded(request);
    return request;
  } catch {
    return;
  }
}

export function renderReply(
  context: Evidence,
  history: Turn[],
  wording: Wording,
  computed?: Response,
) {
  if (
    !wording ||
    wording.version !== 1 ||
    !['system', 'downloaded'].includes(wording.provider) ||
    typeof wording.body !== 'string' ||
    wording.body.length > 240 ||
    /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(wording.body)
  )
    return;
  return frame(context, history, computed)?.render(wording.body);
}

export function validateReply(
  raw: unknown,
  context: Evidence,
  history: Turn[],
  provider: Provider['kind'],
): Wording | undefined {
  if (typeof raw !== 'string' || raw.length > 256) return;
  const wording: Wording = { body: raw.trim(), provider, version: 1 };
  return renderReply(context, history, wording) ? wording : undefined;
}

export function attachReply(state: Library, context: Evidence, wording: Wording): Library {
  if (!stillCurrent(state, context)) return state;
  const turn = state.turns.find((t) => t.id === context.turn.id)!;
  if (
    state.turns.findLast((t) => t.chat === turn.chat)?.id !== turn.id ||
    turn.wording ||
    turn.answer
  )
    return state;
  if (!renderReply({ turn, notes: context.notes }, state.turns, wording)) return state;
  return { ...state, turns: state.turns.map((t) => (t.id === turn.id ? { ...t, wording } : t)) };
}

export async function generateReply(
  context: Evidence,
  history: Turn[],
  provider: Provider,
  signal: AbortSignal,
  timeout = provider.kind === 'downloaded' ? 30000 : 12000,
  writing?: () => void,
) {
  if (signal.aborted) return;
  const request = prepareReply(context, history);
  if (!request) return;
  let cancel: () => void;
  const cancelled = new Promise<undefined>((resolve) => {
    cancel = () => {
      resolve(undefined);
      void provider.cancel(request.id).catch(() => {});
    };
    signal.addEventListener('abort', cancel, { once: true });
  });
  const timer = setTimeout(cancel!, timeout);
  try {
    const raw = await Promise.race([provider.generate(request, { writing }), cancelled]);
    if (!signal.aborted) return validateReply(raw, context, history, provider.kind);
  } catch {
    // Vendor failures must not enter a note, a UI error or a log.
    return;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel!);
  }
}
