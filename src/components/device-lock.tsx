import { useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { Alert, AppState, Platform, Switch, View } from 'react-native';
import { authenticateAsync, getEnrolledLevelAsync, SecurityLevel } from 'expo-local-authentication';
import { Fingerprint, LockKeyhole } from 'lucide-react-native';
import { nativeBridge } from '../ai/system';
import { challenge, lockedAfter } from '../storage/lock';
import { colors } from './tokens';
import { Primary, Txt, s, usePalette } from './glass';
import { finishLaunch } from './launch';

function useAuthentication() {
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  return {
    busy,
    async request(promptMessage: string, success: () => void) {
      if (pending.current) return;
      pending.current = true;
      setBusy(true);
      const result = await challenge({
        enrolled: async () => (await getEnrolledLevelAsync()) !== SecurityLevel.NONE,
        authenticate: () =>
          authenticateAsync({
            promptMessage,
            cancelLabel: 'Cancel',
            disableDeviceFallback: false,
            // Android 10 and below do not allow STRONG | DEVICE_CREDENTIAL.
            biometricsSecurityLevel:
              Platform.OS === 'android' && Number(Platform.Version) < 30 ? 'weak' : 'strong',
          }),
      });
      pending.current = false;
      setBusy(false);
      if (result === 'accepted') success();
      if (result === 'unavailable')
        Alert.alert(
          'Set up a screen lock',
          'Add a passcode or biometrics in device settings, then try again.',
        );
      if (result === 'failed')
        Alert.alert(
          'Couldn’t verify your identity',
          'Your device lock is unchanged. Try again when ready.',
        );
    },
  };
}

export function DeviceGate({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const p = usePalette();
  const [locked, dispatch] = useReducer(lockedAfter, enabled);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const { busy, request } = useAuthentication();
  useEffect(() => {
    nativeBridge?.protectScreen?.(enabled);
    if (!enabled) dispatch('disabled');
    const subscription = AppState.addEventListener('change', (state) => {
      setActive(state === 'active');
      if (state === 'background' && enabled) dispatch('background');
    });
    return () => subscription.remove();
  }, [enabled]);
  if (!enabled || !locked) return children;
  return (
    <View
      onLayout={finishLaunch}
      style={[s.grow, s.center, s.pad, { gap: 14, backgroundColor: p.base }]}
    >
      <LockKeyhole size={38} color={p.accent} />
      <Txt size={26} weight={700} accessibilityRole="header">
        Recall is locked
      </Txt>
      <Txt size={15} color={p.muted} style={{ textAlign: 'center' }}>
        Unlock with your device to see your memories.
      </Txt>
      <Primary
        label="Unlock Recall"
        disabled={busy || !active}
        press={() => void request('Unlock Recall', () => dispatch('accepted'))}
      />
    </View>
  );
}

export function LockControl({
  enabled,
  change,
}: {
  enabled: boolean;
  change: (value: boolean) => void;
}) {
  const { busy, request } = useAuthentication();
  const p = usePalette();
  return (
    <View style={[s.row, { paddingVertical: 12, minHeight: 66 }]}>
      <Fingerprint size={22} color={p.accent} />
      <View style={[s.grow, { gap: 3 }]}>
        <Txt weight={600}>App lock</Txt>
        <Txt size={13} color={p.muted}>
          Require your device passcode or biometrics when you return.
        </Txt>
      </View>
      <Switch
        style={s.switch}
        accessibilityLabel="App lock"
        value={enabled}
        disabled={busy}
        trackColor={
          Platform.OS === 'android' ? p.switchTrack : { true: colors.royal, false: p.muted }
        }
        thumbColor="#FFFFFF"
        onValueChange={(value) =>
          void request(value ? 'Turn on Recall lock' : 'Turn off Recall lock', () => {
            change(value);
          })
        }
      />
    </View>
  );
}
