import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { AppState, Keyboard, Platform } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useChatExit } from '../components/chat-exit';
import { deviceLocale } from '../ai/system';
import type { Turn } from '../domain/memory';
import { useSession } from '../storage/context';
import { inputLanguage, playback, stillPlayable, appendTranscript, voiceDefaults } from './output';
import { HandsFree } from './hands-free';
import { VoiceSession, voiceFailures } from './session';
import { localVoice } from './native';
import { autoplayTarget, leaveVoice } from './interaction';

export function useVoice(
  draft: string,
  change: (text: string) => void,
  show: (text: string) => void,
  pending?: string,
) {
  const { library, chat } = useSession();
  const prefs = library.preferences?.voice ?? voiceDefaults;
  const [session] = useState(() => new VoiceSession(localVoice));
  const [loop] = useState(() => new HandsFree(session));
  const step = useSyncExternalStore(loop.subscribe, loop.snapshot);
  const active = step.phase !== 'off';
  const state = useSyncExternalStore(session.subscribe, session.snapshot);
  const awaiting = useRef<string | undefined>(undefined);
  const sameRoute = useRef(false);
  const [dictated, flag] = useState(false);
  const listening = [
    'checking',
    'permission',
    'starting',
    'listening',
    'finishing',
    'review',
  ].includes(state.phase);
  const stop = useCallback(() => {
    awaiting.current = undefined;
    sameRoute.current = false;
    loop.exit();
  }, [loop]);
  const hold = useCallback(() => {
    awaiting.current = undefined;
    loop.hold();
  }, [loop]);
  function pauseForInput() {
    awaiting.current = undefined;
    loop.pauseForInput();
  }
  useLayoutEffect(() => loop.connect(), [loop]);
  useEffect(
    () =>
      session.connect(() => {
        const waiting = !!awaiting.current || loop.snapshot().phase !== 'off';
        sameRoute.current = false;
        awaiting.current = undefined;
        return waiting;
      }),
    [session, loop],
  );
  useChatExit(stop);
  useFocusEffect(
    useCallback(() => {
      const sub = AppState.addEventListener('change', (next) => {
        if (leaveVoice(session.snapshot().phase, next, Platform.OS)) stop();
      });
      return () => {
        sub.remove();
        stop();
      };
    }, [session, stop]),
  );
  useLayoutEffect(() => {
    if (state.target && !stillPlayable(library, state.target, chat)) stop();
  }, [library, chat, state.target, stop]);
  useLayoutEffect(
    () =>
      session.subscribe(() => {
        const current = session.snapshot();
        if (current.phase !== 'review') return;
        session.stop();
        const text = appendTranscript(draft, current.text ?? '');
        if (!text) {
          loop.hold();
          return show(voiceFailures.lengthy);
        }
        change(text);
        sameRoute.current = true;
        flag(true);
        if (current.tentative)
          show('Only a partial transcript was available. Check it and tap Send.');
      }),
    [session, loop, draft, change, show],
  );
  useEffect(() => {
    if (!awaiting.current) return;
    const target = autoplayTarget(library, chat, awaiting.current, pending);
    if (target === 'wait') return;
    awaiting.current = undefined;
    if (!target || AppState.currentState !== 'active') return loop.hold();
    if (loop.snapshot().phase !== 'off') loop.play(target, prefs, deviceLocale());
    else if (prefs.autoplay) void session.play(target, prefs, deviceLocale());
  }, [library, chat, pending, session, prefs, loop]);
  useEffect(() => {
    if (step.phase !== 'quiet') return;
    const timer = setTimeout(
      () => {
        if (AppState.currentState === 'active') loop.next(step);
        else stop();
      },
      Math.max(0, Math.ceil(step.deadline - performance.now())) + 5,
    );
    return () => clearTimeout(timer);
  }, [loop, step, stop]);

  const read = useCallback(
    (turn: Turn) => {
      if (turn.chat !== chat || pending === turn.id) return;
      stop();
      const target = playback(library, turn);
      if (!target) return show('Ask again for a current answer.');
      Keyboard.dismiss();
      void session.play(target, prefs, deviceLocale());
    },
    [chat, library, pending, prefs, session, show, stop],
  );
  function dictate() {
    if (pending || listening) return;
    Keyboard.dismiss();
    stop();
    void session.listen(inputLanguage(prefs.language, deviceLocale()));
  }
  function handsFree() {
    if (pending || draft.trim() || listening || AppState.currentState !== 'active') return;
    Keyboard.dismiss();
    awaiting.current = undefined;
    session.stop();
    loop.start(inputLanguage(prefs.language, deviceLocale()), draft);
  }
  function sent(id?: string) {
    hold();
    if (dictated && id && sameRoute.current) {
      if (loop.snapshot().phase !== 'off') loop.waitFor(id);
      if (prefs.autoplay || loop.snapshot().phase === 'thinking') awaiting.current = id;
    }
    sameRoute.current = false;
    flag(false);
  }
  return {
    state,
    session,
    read,
    stop,
    hold,
    pauseForInput,
    dictate,
    listening,
    dictated,
    flag,
    sent,
    step,
    loop,
    active,
    handsFree,
  };
}
