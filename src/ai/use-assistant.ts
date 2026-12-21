import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { useChatExit } from '../components/chat-exit';
import { useFocusEffect } from 'expo-router';
import { selectionAsync } from 'expo-haptics';
import { chatExchange } from '../domain/conversation';
import { submit, type Library, type Turn } from '../domain/memory';
import { scopeOf } from '../domain/scope';
import { useSession } from '../storage/context';
import { ask, stillCurrent, type Evidence } from './rag';
import { modelFor } from './local-model';
import { activeMode, chooseProvider } from './mode';
import { attachReply, generateReply, prepareReply } from './generation';
import { nativeBridge, system } from './system';
import {
  completeDialogue,
  pendingSearch,
  planChat,
  retryDialogue,
  runDialogue,
  stillTalking,
  type ChatPlan,
  type DialoguePlan,
} from './dialogue';
import type { Provider } from './provider';

export type Progress = { id: string; phase: 'searching' | 'loading' | 'writing'; body?: string };
type Task = { turn: Turn; abort: AbortController; current: (state: Library) => boolean };

export function useAssistant() {
  const { library, chat, commit, search } = useSession();
  const { provider: downloaded } = modelFor(library.preferences?.download);
  const mode = activeMode(library.preferences?.model, Platform.OS);
  const [progress, update] = useState<Progress>();
  const live = useRef<Task | null>(null);
  const stop = useCallback(() => {
    const task = live.current;
    live.current = null;
    task?.abort.abort();
    update(undefined);
  }, []);
  useChatExit(stop);
  useFocusEffect(
    useCallback(() => {
      const listener = AppState.addEventListener('change', (status) => {
        if (status !== 'active') stop();
      });
      const pressure =
        Platform.OS === 'android'
          ? nativeBridge?.addListener?.('memoryWarning', stop)
          : AppState.addEventListener('memoryWarning', stop);
      return () => {
        pressure?.remove();
        listener.remove();
        stop();
      };
    }, [stop]),
  );
  useEffect(() => {
    const request = live.current;
    if (request && (request.turn.chat !== chat || !request.current(library))) stop();
  }, [library, chat, stop]);

  const begin = useCallback((turn: Turn, current: Task['current'], phase: Progress['phase']) => {
    const job = { turn, abort: new AbortController(), current };
    live.current = job;
    const active = () => live.current === job && !job.abort.signal.aborted;
    const show = (phase: Progress['phase'], body?: string) => {
      if (active()) update({ id: turn.id, phase, body });
    };
    const end = () => {
      if (active()) {
        live.current = null;
        update(undefined);
      }
    };
    show(phase);
    return { job, active, show, end, signal: job.abort.signal };
  }, []);

  const phrase = useCallback(
    (context: Evidence, history: Turn[]) => {
      const plan = mode !== 'search' ? prepareReply(context, history) : undefined;
      if (!plan) return;
      const { active, show, end, signal } = begin(
        context.turn,
        (state) => stillCurrent(state, context),
        'loading',
      );
      void chooseProvider(mode, system, downloaded, plan.locale, signal)
        .then((provider) =>
          provider
            ? generateReply(context, history, provider, signal, undefined, () => show('writing'))
            : undefined,
        )
        .then((wording) => {
          if (active() && wording) commit((state) => attachReply(state, context, wording));
        })
        .catch(() => {})
        .finally(end);
    },
    [begin, commit, mode, downloaded],
  );

  const lookup = useCallback(
    (turn: Turn, source: 'personal' | 'sample') => {
      const scope = scopeOf(library, turn.chat);
      const { active, end, signal } = begin(
        turn,
        (state) =>
          scopeOf(state, turn.chat) === scope &&
          state.turns.findLast((t) => t.chat === turn.chat) === turn,
        'searching',
      );
      // Allow the pending row to mount before synchronous local SQLite work.
      const frame = requestAnimationFrame(() => {
        if (!active()) return;
        const next = requestAnimationFrame(() => {
          if (!active()) return;
          let answer: Evidence | undefined;
          let history: Turn[] = [];
          const saved = commit((state) => {
            if (
              !active() ||
              scopeOf(state, turn.chat) !== scope ||
              state.turns.findLast((t) => t.chat === turn.chat) !== turn
            )
              return state;
            history = state.turns.filter((t) => t !== turn);
            const found = ask(
              { ...state, turns: history },
              turn.question!,
              turn.chat,
              search,
              turn.date,
              source,
            );
            answer = { ...found, turn: { ...found.turn, id: turn.id } };
            const replacement = answer.turn;
            return { ...state, turns: state.turns.map((t) => (t === turn ? replacement : t)) };
          });
          end();
          if (saved && answer) phrase(answer, history);
        });
        signal.addEventListener('abort', () => cancelAnimationFrame(next), { once: true });
      });
      signal.addEventListener('abort', () => cancelAnimationFrame(frame), { once: true });
    },
    [begin, library, search, commit, phrase],
  );

  const write = useCallback(
    (plan: DialoguePlan, provider: Provider) => {
      const { active, show, end, signal } = begin(
        plan.turn,
        (state) => stillTalking(state, plan),
        'loading',
      );
      void runDialogue(plan, provider, signal, (body) => show('writing', body))
        .then((result) => {
          if (active() && result) commit((state) => completeDialogue(state, plan, result));
        })
        .finally(end);
    },
    [begin, commit],
  );

  const submitChat = useCallback(
    (input: string, access: boolean, provider: Provider) => {
      if (!input.trim() || !provider) return false;
      stop();
      let plan: ChatPlan | undefined;
      const saved = commit((state) => {
        plan = planChat(state, input, chat, access, search, Date.now(), true);
        return { ...state, turns: [...state.turns, plan.turn] };
      });
      if (!saved || !plan) return false;
      void selectionAsync().catch(() => {});
      if (plan.kind === 'generate') write(plan, provider);
      else if (plan.kind === 'lookup') lookup(plan.turn, plan.source);
      return plan.turn.id;
    },
    [chat, commit, lookup, search, stop, write],
  );

  const retry = useCallback(
    (id: string, provider?: Provider) => {
      if (live.current) return false;
      let rerun: DialoguePlan | undefined;
      let scan: Turn | undefined;
      const saved = commit((state) => {
        const last = state.turns.findLast((t) => t.chat === chat);
        if (!last || last.id !== id) return state;
        if (last.method === 'search') scan = { ...last };
        else if (provider) rerun = retryDialogue(state, id, chat);
        const turn = scan ?? rerun?.turn;
        return turn ? { ...state, turns: state.turns.map((t) => (t === last ? turn : t)) } : state;
      });
      if (!saved) return false;
      if (scan) lookup(scan, scopeOf(library, chat)?.status === 'sample' ? 'sample' : 'personal');
      else if (provider && rerun) write(rerun, provider);
      else return false;
      return true;
    },
    [commit, chat, library, lookup, write],
  );

  const submitText = useCallback(
    (input: string, action: 'ask' | 'save' | 'social', sample = false) => {
      const value = input.trim();
      if (!value) return false;
      stop();
      let context: Evidence | undefined;
      let turn: Turn | undefined;
      let history: Turn[] = [];
      const saved = commit((state) => {
        if (action === 'save') return submit(state, value, chat, 'save');
        history = state.turns;
        if (action === 'social') {
          const next = chatExchange(state, {
            text: value,
            method: 'social',
            chat,
            date: Date.now(),
            kind: 'chat',
          });
          context = { turn: next.turns.at(-1)!, notes: [] };
          return next;
        }
        turn = pendingSearch(history, value, chat);
        return { ...state, turns: [...history, turn] };
      });
      if (!saved) return false;
      void selectionAsync().catch(() => {});
      if (context) phrase(context, history);
      if (turn) lookup(turn, sample ? 'sample' : 'personal');
      return turn?.id ?? context?.turn.id ?? true;
    },
    [chat, commit, lookup, phrase, stop],
  );
  return { submitText, submitChat, pending: progress?.id, progress, stop, retry };
}
