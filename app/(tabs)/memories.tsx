import { router, useFocusEffect } from 'expo-router';
import { leaveChat } from '../../src/components/chat-exit';
import { useDeleteMemory, useFeedback } from '../../src/components/feedback';
import type { Memory } from '../../src/domain/memory';
import { Plus } from 'lucide-react-native';
import { Screen } from '../../src/components/screen';
import { Circle } from '../../src/components/glass';
import { Archive } from '../../src/components/archive';
import { useSession } from '../../src/storage/context';

function open(m: Memory) {
  router.push({ pathname: '/memory', params: { id: m.id } });
}
export default function MemoriesScreen() {
  useFocusEffect(leaveChat);
  const { library, generation } = useSession();
  const erase = useDeleteMemory();
  const { toast } = useFeedback();
  const create = () => router.push('/memory');
  return (
    <Screen title="Memories" right={<Circle icon={Plus} label="Add memory" press={create} />}>
      <Archive key={generation} data={library} erase={erase} create={create} open={open} />
      {toast}
    </Screen>
  );
}
