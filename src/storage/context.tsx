import { NoticeProvider } from '../components/notice-provider';
import { switchChat } from '../domain/scope';
import { BrowseProvider } from '../components/browse';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { removeWeights, weights, multilingual } from '../ai/local-model';
import { Alert, View } from 'react-native';
import { DeviceGate } from '../components/device-lock';
import { Primary, Txt, s, Theme, usePalette } from '../components/glass';
import type { Library } from '../domain/memory';
import type { Retrieval } from '../search/index';
import type { Change } from './library';
import { useLibrary } from './library';

type Session = {
  library: Library;
  search: Retrieval;
  semantic: boolean;
  commit: (next: Change) => boolean;
  reset: () => void;
  generation: number;
  chat: string;
  choose: (id: string) => void;
};
const Context = createContext<Session | null>(null);
export function useSession() {
  const session = useContext(Context);
  if (!session) throw new Error('Session provider is missing');
  return session;
}
export function SessionProvider({ children }: { children: ReactNode }) {
  const { library, commit, retry, search, semantic } = useLibrary();
  const [temporary, begin] = useState(() => String(Date.now()));
  const chat = library?.session?.active ?? temporary;
  const choose = useCallback((id: string) => commit((data) => switchChat(data, id)), [commit]);
  const [generation, refresh] = useState(0);
  function reset() {
    if (commit({ memories: [], turns: [] })) {
      void removeWeights().then(() => {
        if ([weights, multilingual].some((store) => store.snapshot().state === 'error'))
          Alert.alert(
            'Check downloaded files',
            'Your memories were cleared. Try removing the model in Settings.',
          );
      });
      begin(String(Date.now()));
      refresh((value) => value + 1);
    }
  }
  return (
    <Theme preferences={library?.preferences}>
      {library && search ? (
        <Context.Provider
          value={{ library, search, semantic, commit, chat, choose, reset, generation }}
        >
          <DeviceGate enabled={!!library.preferences?.lock}>
            <NoticeProvider key={generation}>
              <BrowseProvider>{children}</BrowseProvider>
            </NoticeProvider>
          </DeviceGate>
        </Context.Provider>
      ) : (
        <ReadError retry={retry} />
      )}
    </Theme>
  );
}
function ReadError({ retry }: { retry: () => void }) {
  const p = usePalette();
  return (
    <View style={[s.grow, s.center, s.pad, s.stack, { backgroundColor: p.base }]}>
      <Txt>Couldn’t read your library. Saved data is unchanged.</Txt>
      <Primary label="Try again" press={retry} />
    </View>
  );
}
