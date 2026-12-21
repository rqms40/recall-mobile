import { useCallback } from 'react';
import { router } from 'expo-router';
import { History } from '../src/components/history';
import { useSession } from '../src/storage/context';
function close() {
  router.dismissTo('/');
}
export default function HistoryScreen() {
  const { choose } = useSession();
  const resume = useCallback(
    (id: string) => {
      choose(id);
      close();
    },
    [choose],
  );
  return <History close={close} resume={resume} />;
}
