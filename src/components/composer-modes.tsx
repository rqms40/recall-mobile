import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  BackHandler,
  ScrollView,
  StyleSheet,
  Keyboard,
  View,
  Switch,
  useWindowDimensions,
} from 'react-native';
import { router } from 'expo-router';
import { Bookmark, Check, ChevronDown, ChevronRight } from 'lucide-react-native';
import { s, Tap, Txt, usePalette } from './glass';
import type { Composer, Control } from '../domain/composer';
import { modes, type ProviderStatus } from '../ai/mode';
import { readinessLabel } from '../ai/provider';
import { modelFor } from '../ai/local-model';
import { useSession } from '../storage/context';
import { Mascot } from './mascot';
import { compactStatus } from './composer-layout';
import type { Pose } from '../domain/companion';

const modeNames = { auto: 'Auto', ask: 'Ask', ai: 'AI Chat', save: 'Save once' };
const controls: Control[] = ['auto', 'ask', 'ai', 'save'];

// Move the screen reader independently of text-input focus. Let the native
// accessibility tree include the newly visible control before focusing it.
function focusForReader(target: React.RefObject<React.ComponentRef<typeof Tap> | null>) {
  const frame = requestAnimationFrame(() => {
    if (target.current) AccessibilityInfo.sendAccessibilityEvent(target.current, 'focus');
  });
  return () => cancelAnimationFrame(frame);
}

export function ModeButton({
  state,
  open,
  expanded,
}: {
  state: Composer;
  open: () => void;
  expanded: boolean;
}) {
  const p = usePalette();
  const label = modeNames[state.saving ? 'save' : state.mode];
  const button = useRef<React.ComponentRef<typeof Tap>>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    const closed = wasOpen.current && !expanded;
    wasOpen.current = expanded;
    if (closed && p.reader) return focusForReader(button);
  }, [expanded, p.reader]);
  return (
    <Tap
      ref={button}
      accessibilityLabel={'Mode, ' + label}
      accessibilityHint="Opens the menu of actions for your next message."
      accessibilityState={{ expanded }}
      onPress={open}
      style={[s.row, { minHeight: 48, minWidth: 48, flexShrink: 1, gap: 4, paddingHorizontal: 6 }]}
    >
      <Txt weight={700} color={p.accent} style={{ flexShrink: 1 }}>
        {label}
      </Txt>
      <ChevronDown size={17} color={p.accent} />
    </Tap>
  );
}

// Keep the picker in the same native window as the draft so opening it
// doesn't take input focus or move the keyboard.
export function ModeMenu({
  state,
  select,
  close,
  bottom,
}: {
  state: Composer;
  select: (choice: Control) => void;
  close: () => void;
  bottom: number;
}) {
  const p = usePalette();
  const { fontScale } = useWindowDimensions();
  const current = useRef<React.ComponentRef<typeof Tap>>(null);
  useEffect(() => {
    if (p.reader) return focusForReader(current);
  }, [p.reader]);
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => back.remove();
  }, [close]);

  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal onAccessibilityEscape={close}>
      <Tap
        style={[StyleSheet.absoluteFill, { backgroundColor: p.dark ? '#00000042' : '#12213D14' }]}
        accessibilityLabel="Close mode menu"
        onPress={close}
      />
      <View
        pointerEvents="box-none"
        style={{
          flex: 1,
          justifyContent: 'flex-end',
          paddingTop: 6,
          marginBottom: bottom,
          marginHorizontal: 20,
        }}
      >
        <View
          style={{
            width: Math.max(220, 176 * fontScale),
            maxWidth: '100%',
            flexShrink: 1,
            borderRadius: 24,
            backgroundColor: p.solid,
            borderColor: p.edge,
            borderWidth: 1,
            boxShadow: p.dark ? '0 6px 22px #00000050' : '0 6px 22px #142F5626',
          }}
        >
          <ScrollView
            style={{ borderRadius: 24 }}
            contentContainerStyle={{ padding: 6 }}
            keyboardShouldPersistTaps="always"
            alwaysBounceVertical={false}
          >
            {controls.map((choice) => {
              const selected = choice === (state.saving ? 'save' : state.mode);
              const label = choice === 'save' && selected ? 'Cancel save' : modeNames[choice];
              return (
                <Tap
                  key={choice}
                  ref={selected ? current : undefined}
                  accessibilityLabel={label}
                  accessibilityState={{ selected }}
                  onPress={() => {
                    close();
                    if (!selected || choice === 'save') select(choice);
                  }}
                  style={[
                    s.row,
                    {
                      minHeight: 48,
                      paddingHorizontal: 14,
                      paddingVertical: 6,
                      borderTopWidth: choice === 'save' ? 1 : 0,
                      borderTopColor: p.rule,
                    },
                  ]}
                >
                  <View style={{ width: 20 }}>
                    {selected ? (
                      <Check color={p.accent} size={20} />
                    ) : choice === 'save' ? (
                      <Bookmark color={p.muted} size={19} />
                    ) : null}
                  </View>
                  <Txt weight={selected ? 700 : 500} style={s.grow}>
                    {label}
                  </Txt>
                </Tap>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </View>
  );
}

export function ChatReadiness({
  access,
  change,
  status,
  inline,
}: {
  access: boolean;
  change: (next: boolean) => void;
  status: ProviderStatus;
  inline: boolean;
}) {
  const p = usePalette();
  const { library } = useSession();
  const { store } = modelFor(library.preferences?.download);
  const { mode, provider } = status;
  const ready =
    provider?.kind === 'downloaded' ? store.spec.name : provider ? 'System AI' : undefined;
  const label = ready
    ? ready + ' · Ready'
    : mode === 'search'
      ? 'Search only · AI Chat unavailable'
      : (mode === 'auto' ? 'Automatic' : modes[mode]) +
        ' · ' +
        (status.checkingFile
          ? 'Checking model file…'
          : status.status
            ? readinessLabel(status.status)
            : 'Checking…');
  return (
    <View style={inline && [s.row, { gap: 4 }]}>
      <Tap
        accessibilityLabel={'AI setup, ' + label}
        style={[
          s.row,
          { minHeight: 48, gap: 3, paddingLeft: 5 },
          inline ? s.grow : { paddingRight: 5 },
        ]}
        onPress={() => {
          Keyboard.dismiss();
          router.push('/models');
        }}
      >
        <Txt color={ready ? p.muted : p.accent} size={13} weight={600} style={s.grow}>
          {inline ? compactStatus(status, library.preferences?.download) : label}
        </Txt>
        {!inline && (
          <Txt size={13} color={p.accent} weight={700}>
            Setup
          </Txt>
        )}
        <ChevronRight size={16} color={p.accent} />
      </Tap>
      <View
        style={[
          s.row,
          { minHeight: 48 },
          // Include the switch width so both labels fit two lines at 150%.
          inline ? { flex: 1.2, gap: 2 } : { paddingLeft: 5, paddingBottom: 4 },
        ]}
      >
        <View style={s.grow}>
          <Txt weight={700} size={14} style={inline && { lineHeight: 19 }}>
            Use saved memories
          </Txt>
          {!inline && (
            <Txt color={p.muted} size={12}>
              {access ? 'Check originals in this scope.' : 'This conversation stays visible.'}
            </Txt>
          )}
        </View>
        <Switch
          style={s.switch}
          accessibilityLabel="Use saved memories"
          accessibilityHint="Off uses only recent AI Chat messages. Turning it off stops a pending answer."
          value={access}
          trackColor={p.switchTrack}
          thumbColor="#FFFFFF"
          onValueChange={change}
        />
      </View>
    </View>
  );
}

export function ChatWelcome({ pose, compact }: { pose: Pose; compact: boolean }) {
  const p = usePalette();
  const [size, setSize] = useState(0);
  return (
    <View
      style={[s.grow, s.center, s.pad, { gap: 12, overflow: 'hidden' }]}
      onLayout={(e) => setSize(e.nativeEvent.layout.height)}
    >
      {size > 68 && (
        <Mascot
          size={Math.min(compact ? 102 : 176, Math.floor(size * (compact ? 0.75 : 0.45)))}
          state={pose}
        />
      )}
      {!compact && size > 238 && (
        <>
          <Txt weight={700} size={24}>
            What’s on your mind?
          </Txt>
          <Txt size={15} color={p.muted} style={{ textAlign: 'center' }}>
            Recent turns stay in this chat. Nothing becomes a memory unless you save it.
          </Txt>
        </>
      )}
    </View>
  );
}
