import {
  createContext,
  useContext,
  useCallback,
  useState,
  type ReactNode,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { Keyboard } from 'react-native';
import { router } from 'expo-router';
import type { Query, BrowseView } from '../domain/filters';

import type { Axis } from '../domain/chronology';
import type { DayRange } from '../domain/dates';

type Browse = {
  view: BrowseView;
  show: (view: BrowseView) => void;
  query: Query;
  jump: (axis: Axis, range: DayRange) => void;
  position: number;
  set: Dispatch<SetStateAction<Query>>;
};
const State = createContext<Browse | null>(null);
export function BrowseProvider({ children }: { children: ReactNode }) {
  const [view, show] = useState<BrowseView>('All');
  const [query, set] = useState<Query>({});
  const [position, move] = useState(0);
  const jump = useCallback((axis: Axis, range: DayRange) => {
    Keyboard.dismiss();
    set({ axis, range: { start: range.start, end: range.end } });
    show('Calendar');
    // Native tabs retain scroll position. Reveal the new selection even if
    // the previous month was scrolled entirely out of view.
    move((n) => n + 1);
    router.navigate('/memories');
  }, []);
  return (
    <State.Provider value={{ view, show, query, set, jump, position }}>{children}</State.Provider>
  );
}
export function useBrowse() {
  const state = useContext(State);
  if (!state) throw Error('Missing library view');
  return state;
}
export function editFilters(from: 'library' | 'jump' | 'chat' = 'library') {
  Keyboard.dismiss();
  router.push({ pathname: '/filters', params: { from } });
}
