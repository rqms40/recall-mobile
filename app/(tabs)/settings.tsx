import { useFocusEffect } from 'expo-router';
import { leaveChat } from '../../src/components/chat-exit';
import { Screen } from '../../src/components/screen';
import { Privacy } from '../../src/components/privacy';
import { useSession } from '../../src/storage/context';

export default function SettingsScreen() {
  useFocusEffect(leaveChat);
  const { library, commit, reset } = useSession();
  return (
    <Screen title="Settings">
      <Privacy data={library} reset={reset} commit={commit} />
    </Screen>
  );
}
