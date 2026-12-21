import { Tour } from '../../src/components/tour';
import { useSession } from '../../src/storage/context';
import { finishTour } from '../../src/domain/tour';
import { NativeTabs } from 'expo-router/native-tabs';
import { Keyboard, Platform } from 'react-native';
import { useEffect } from 'react';
import { usePathname } from 'expo-router';
import { leaveChat } from '../../src/components/chat-exit';
import { usePalette } from '../../src/components/glass';

export default function Tabs() {
  const p = usePalette();
  const path = usePathname();
  useEffect(() => {
    if (path === '/memories' || path === '/settings') leaveChat();
  }, [path]);
  const { library, commit } = useSession();
  if (library.preferences?.tourPending) return <Tour onDone={() => commit(finishTour)} />;
  const ios = Platform.OS === 'ios';
  return (
    <NativeTabs
      backBehavior="initialRoute"
      screenListeners={{
        tabPress: () => {
          Keyboard.dismiss();
          leaveChat();
        },
      }}
      backgroundColor={ios ? undefined : p.base}
      labelVisibilityMode="labeled"
      tintColor={p.accent}
      iconColor={{ default: p.muted, selected: p.accent }}
      indicatorColor={p.tint}
      rippleColor={ios ? undefined : p.ripple}
      labelStyle={{ default: { color: p.muted }, selected: { color: p.accent } }}
    >
      <NativeTabs.Trigger name="index" disableAutomaticContentInsets={ios}>
        <NativeTabs.Trigger.Icon
          sf={{ default: 'bubble.left', selected: 'bubble.left.fill' }}
          md="chat_bubble"
        />
        <NativeTabs.Trigger.Label>Chat</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="memories" disableAutomaticContentInsets={ios}>
        <NativeTabs.Trigger.Icon
          sf={{ default: 'square.stack', selected: 'square.stack.fill' }}
          md="layers"
        />
        <NativeTabs.Trigger.Label>Memories</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="settings" disableAutomaticContentInsets={ios}>
        <NativeTabs.Trigger.Icon sf="gearshape" md="settings" />
        <NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
