import { useMemo } from 'react';
import { Keyboard } from 'react-native';
import { router } from 'expo-router';
import { selectionAsync } from 'expo-haptics';
import { Chat } from '../../src/components/chat';
import { useSession } from '../../src/storage/context';
import { useAssistant } from '../../src/ai/use-assistant';
import { nextId, type Memory } from '../../src/domain/memory';
import { chatTitle } from '../../src/domain/history';

function open(m: Memory) {
  Keyboard.dismiss();
  router.push({ pathname: '/memory', params: { id: m.id } });
}
function create() {
  Keyboard.dismiss();
  router.push({ pathname: '/memory', params: { from: 'chat' } });
}
function history() {
  Keyboard.dismiss();
  router.push('/history');
}

export default function ChatScreen() {
  const { library, chat, choose } = useSession();
  const assistant = useAssistant();
  const turns = useMemo(() => library.turns.filter((t) => t.chat === chat), [library.turns, chat]);
  function start() {
    Keyboard.dismiss();
    assistant.stop();
    choose(nextId(Date.now(), [{ id: chat }, ...library.turns.map((t) => ({ id: t.chat }))]));
    void selectionAsync().catch(() => {});
  }
  return (
    <Chat
      key={chat}
      chatId={chat}
      title={chatTitle(library, chat)}
      memories={library.memories}
      turns={turns}
      open={open}
      create={create}
      history={history}
      start={start}
      {...assistant}
    />
  );
}
