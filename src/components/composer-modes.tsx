import { useState } from 'react';
import { Keyboard, View, Switch, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { s, Tap, Txt, usePalette } from './glass';
import { radius } from './tokens';
import type { Composer, Control } from '../domain/composer';
import { modes, type ProviderStatus } from '../ai/mode';
import { readinessLabel } from '../ai/provider';
import { modelFor } from '../ai/local-model';
import { useSession } from '../storage/context';
import { Mascot } from './mascot';
import { compactStatus, modeLayout } from './composer-layout';
import type { Pose } from '../domain/companion';

const controls: [Control, string][] = [
  ['auto', 'Auto'],
  ['ask', 'Ask'],
  ['save', 'Save'],
  ['ai', 'AI Chat'],
];
const fitted = { auto: '20%', ask: '18%', save: '28%', ai: '30%' } as const;
export function ModeBar({
  state,
  select,
  compact = false,
}: {
  state: Composer;
  select: (next: Control) => void;
  compact?: boolean;
}) {
  const p = usePalette();
  const { width, fontScale } = useWindowDimensions();
  const layout = modeLayout(width, fontScale, compact);
  const active = state.saving ? 'save' : state.mode;
  return (
    <View
      style={[
        s.row,
        {
          gap: 3,
          flexWrap: 'wrap',
          padding: 3,
          backgroundColor: p.panel,
          borderColor: p.edge,
          borderWidth: 1,
          borderRadius: radius.card,
          marginBottom: 6,
        },
      ]}
    >
      {controls.map(([key, name]) => {
        const selected = active === key;
        return (
          <Tap
            key={key}
            accessibilityLabel={
              key === 'save' ? (selected ? 'Cancel Save' : 'Save next message') : name
            }
            accessibilityState={{ selected }}
            onPress={() => select(key)}
            style={[
              s.center,
              {
                flexGrow: 1,
                flexBasis:
                  layout === 'wrapped'
                    ? '46%'
                    : layout === 'fitted'
                      ? fitted[key]
                      : key === 'ai'
                        ? '26%'
                        : '21%',
                minHeight: 48,
                backgroundColor: selected ? p.tint : undefined,
                borderRadius: radius.control,
                paddingHorizontal: 2,
              },
            ]}
          >
            <Txt
              color={selected ? p.accent : p.muted}
              weight={selected ? 700 : 600}
              size={14}
              style={{ textAlign: 'center' }}
            >
              {key === 'save' && selected ? 'Cancel' : name}
            </Txt>
          </Tap>
        );
      })}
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
