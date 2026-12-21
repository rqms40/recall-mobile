import { switchChat } from '../domain/scope';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import type { Library } from '../domain/memory';
import { persist } from './database';
import { bundledSearch } from '../search/bundled';
import { openLibrary } from './open';

export type Change = Library | ((latest: Library) => Library);
function read() {
  try {
    return openLibrary();
  } catch {
    return null;
  }
}

export function useLibrary() {
  const [state, update] = useState(read);
  const current = useRef(state);
  useEffect(
    () => () => {
      current.current?.db.closeSync();
    },
    [],
  );
  const search = state?.search;
  const memories = state?.library.memories;
  const [semantic, setSemantic] = useState(false);
  useEffect(() => {
    if (!search) return;
    let active = true;
    bundledSearch()
      .then((model) => {
        if (active && model) {
          search.use(model);
          setSemantic(true);
        }
      })
      .catch(() => {}); // FTS stays available without a model.
    return () => {
      active = false;
    };
  }, [search]);
  useEffect(() => {
    if (!semantic || !memories || !search) return;
    const work = search.index(memories);
    let timer: ReturnType<typeof setTimeout>;
    function chunk() {
      try {
        const start = Date.now();
        do {
          if (work.next().done) return;
        } while (Date.now() - start < 5);
        timer = setTimeout(chunk, 12);
      } catch {
        setSemantic(false);
      }
    }
    timer = setTimeout(chunk, 0);
    return () => clearTimeout(timer);
  }, [memories, search, semantic]);
  const commit = useCallback((change: Change) => {
    const saved = current.current;
    if (!saved) return false;
    try {
      const next = typeof change === 'function' ? change(saved.library) : change;
      if (next === saved.library) return true;
      const last = next.turns.at(-1);
      const active =
        !next.session && last && next.turns.length > saved.library.turns.length
          ? switchChat(next, last.chat)
          : next;
      const library = persist(saved.db, saved.library, active);
      if (saved.library.memories !== library.memories) saved.search.invalidate(library.memories);
      current.current = { ...saved, library };
      update(current.current);
      return true;
    } catch {
      Alert.alert('Couldn’t save your change', 'Please check the available storage and try again.');
      return false;
    }
  }, []);
  return {
    library: state?.library,
    db: state?.db,
    search,
    semantic,
    commit,
    retry: () => {
      current.current = read();
      update(current.current);
    },
  };
}
