import { Platform } from 'react-native';
import { activeMode } from '../src/ai/mode';
import { router } from 'expo-router';
import { Sheet } from '../src/components/memories';
import { ModelControls } from '../src/components/model-controls';
import { useSession } from '../src/storage/context';

export default function ModelScreen() {
  const { library, commit } = useSession();
  return (
    <Sheet
      title="On-device AI"
      close={() => (router.canGoBack() ? router.back() : router.replace('/settings'))}
    >
      <ModelControls
        mode={activeMode(library.preferences?.model, Platform.OS)}
        onChange={(model) => {
          commit((latest) => ({ ...latest, preferences: { ...latest.preferences, model } }));
        }}
      />
    </Sheet>
  );
}
