import { useDeleteMemory } from '../src/components/feedback';
import { router, useLocalSearchParams, Redirect } from 'expo-router';
import { Editor } from '../src/components/memories';
import { useSession } from '../src/storage/context';
import { localClock } from '../src/domain/dates';
import { nextId } from '../src/domain/memory';

export default function MemoryScreen() {
  const { library, commit, chat } = useSession();
  const { id, from } = useLocalSearchParams<{ id?: string; from?: string }>();
  const erase = useDeleteMemory();
  const current = library.memories.find((m) => m.id === id);
  if (id && !current) return <Redirect href="/memories" />;
  return (
    <Editor
      memory={current}
      chatId={from === 'chat' ? chat : undefined}
      close={() => (router.canGoBack() ? router.back() : router.replace('/memories'))}
      erase={erase}
      save={(draft) =>
        commit((state) => {
          const memory = current
            ? draft
            : { ...draft, id: nextId(draft.date, [...state.memories, ...state.turns]) };
          const next = {
            ...state,
            memories:
              current && !current.sample
                ? state.memories.map((m) => (m.id === memory.id ? memory : m))
                : [memory, ...state.memories.filter((m) => m.id !== memory.id)],
          };
          if (!current && from === 'chat')
            next.turns = [
              ...state.turns,
              {
                id: memory.id,
                source: memory.id,
                chat,
                date: memory.date,
                local: localClock(memory.date),
                question: null,
              },
            ];
          return next;
        })
      }
    />
  );
}
