import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { AccessibilityInfo, AppState, Platform } from 'react-native';
import { notices, type Notice } from '../domain/feedback';

async function readingTime(ms: number) {
  if (Platform.OS === 'android') return AccessibilityInfo.getRecommendedTimeoutMillis(ms);
  return (await AccessibilityInfo.isScreenReaderEnabled()) ? Math.max(ms, 15000) : ms;
}

type Manager = ReturnType<typeof notices>;
const NoticeContext = createContext<{ manager: Manager; item?: Notice } | null>(null);
export function useNotices() {
  const context = useContext(NoticeContext);
  if (!context) throw Error('Missing feedback provider');
  return context;
}

// Shared across the editor's dismissal and its destination. A new notice
// replaces any earlier inverse. Lock, a reset or backgrounding drops it.
export function NoticeProvider({ children }: { children: ReactNode }) {
  const [item, display] = useState<Notice>();
  const manager = useMemo(
    () =>
      notices(
        display,
        (ms, fn) => {
          const timer = setTimeout(fn, ms);
          return () => clearTimeout(timer);
        },
        readingTime,
      ),
    [],
  );
  const clear = useCallback(() => manager.clear(), [manager]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') clear();
    });
    return () => {
      sub.remove();
      clear();
    };
  }, [clear]);
  const message = item?.message;
  const action = item?.undo;
  useEffect(() => {
    if (message && Platform.OS === 'ios')
      AccessibilityInfo.announceForAccessibility(message + (action ? '. Undo available.' : ''));
  }, [message, action]);
  const value = useMemo(() => ({ manager, item }), [manager, item]);
  return <NoticeContext.Provider value={value}>{children}</NoticeContext.Provider>;
}
